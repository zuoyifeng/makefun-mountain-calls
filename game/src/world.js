// The mountain pass: nine connected regions on a 3x3 grid, each a 56x20 ASCII map of rooms and
// corridors cut from the rock. A region is built once from the seed and then mutates every time
// the adventurer turns back into it, so the return journey is never the outward one. All map
// generation is deterministic: the same seed always builds the same pass.
import {
  CFG,
  DIR,
  FOES,
  GEAR,
  GLYPH,
  QUESTS,
  QUEST_ORDER,
  REGION_EDGES,
  REGION_GRID,
  REGION_NAMES,
} from './config.js';
import { dangerGear } from './gear.js';
import { hash32, makeRandom, nearestIndex, pick, randInt } from './rng.js';

const keyOf = (x, y) => `${x},${y}`;

/** The 3x3 grid position of a region index. */
export function gridOf(index) {
  return REGION_GRID[index];
}

/** The direction from region a to adjacent region b, or null. */
export function directionBetween(a, b) {
  const ga = REGION_GRID[a];
  const gb = REGION_GRID[b];
  if (ga.col === gb.col) return gb.row < ga.row ? 'north' : 'south';
  if (ga.row === gb.row) return gb.col < ga.col ? 'west' : 'east';
  return null;
}

/** Every region adjacent to `index` on the pass, with the edge's gear gate (rope on the rung). */
export function neighborsOf(index) {
  const out = [];
  for (const [a, b] of REGION_EDGES) {
    if (a === index) out.push({ to: b, gate: rungGate(a, b) });
    else if (b === index) out.push({ to: a, gate: rungGate(a, b) });
  }
  return out;
}

/** The 4-7 rung is the only optional shortcut, and it wants a rope; every other edge is open. */
function rungGate(a, b) {
  return (a === 4 && b === 7) || (a === 7 && b === 4) ? 'rope' : null;
}

/** The quest this seed sets, and the deep region that holds its object. */
export function chooseQuest(seed) {
  const questId = QUEST_ORDER[hash32(seed, 'quest') % QUEST_ORDER.length];
  const deep = [5, 6, 7, 8];
  const target = deep[hash32(seed, 'target') % deep.length];
  return { id: questId, target, def: QUESTS[questId] };
}

/**
 * Where each seed puts the gear it needs and the three runestones it scatters. The traversal and
 * action gear always sit in regions before the target, so the quest can never be sealed off; the
 * rope is early enough to make the 4-7 rung a real shortcut; one clue is true, two mislead.
 */
export function planPlacements(seed, quest) {
  const random = makeRandom(seed, 'placements');
  const before = [...Array(quest.target).keys()];
  const shuffledBefore = before.slice().sort((a, b) => hash32(seed, 'order', a) - hash32(seed, 'order', b));
  const used = new Set();
  const takeRegion = () => {
    for (const index of shuffledBefore) if (!used.has(index)) return index;
    for (const index of before) if (!used.has(index)) return index;
    return before[0] ?? 0;
  };
  const place = (id) => {
    const index = takeRegion();
    used.add(index);
    return index;
  };

  const gear = new Map();
  const addGear = (index, id) => {
    if (!gear.has(index)) gear.set(index, []);
    gear.get(index).push(id);
  };
  addGear(place(quest.def.traversal), quest.def.traversal);
  addGear(place(quest.def.action), quest.def.action);
  // The rope is early on purpose: it opens the 4-7 rung as a short way home.
  addGear(place('rope'), 'rope');
  addGear(place('charm'), 'charm');
  const extra = quest.id === 'beast' ? 'lantern' : 'blade';
  addGear(place(extra), extra);
  addGear(place('stone'), 'stone');
  addGear(place('ration'), 'ration');

  const trueRegion = before[randInt(random, 0, Math.max(0, before.length - 1))] ?? 0;
  const others = deepRegions().filter((index) => index !== quest.target);
  const falseA = others[0];
  const falseB = others[others.length - 1];
  const objectName = quest.id === 'relic' ? 'relic' : quest.id === 'curse' ? 'hollow bell' : 'beast';
  const trueText =
    `${REGION_NAMES[quest.target]} R${quest.target + 1}: ` +
    `${GEAR[quest.def.traversal].name} opens it, ${GEAR[quest.def.action].name} finishes it.`;
  const falseTextA = `False lead: the ${objectName} is not in ${REGION_NAMES[falseA]} R${falseA + 1}.`;
  const falseTextB =
    `False lead: skip ${REGION_NAMES[falseB]} R${falseB + 1}. ${GEAR[quest.def.traversal].name} still opens the true way.`;
  const clues = [
    { id: 'true', region: trueRegion, true: true, text: trueText },
    { id: 'falseA', region: Math.min(quest.target - 2 < 0 ? 0 : quest.target - 2, 4), true: false, text: falseTextA },
    { id: 'falseB', region: Math.max(1, quest.target - 1), true: false, text: falseTextB },
  ];

  const enemies = new Map();
  for (let index = 0; index < 9; index += 1) {
    const count = 1 + (index >= 4 ? 1 : 0) + (hash32(seed, 'foes', index) % 2);
    const list = [];
    for (let n = 0; n < count; n += 1) {
      const pool = index >= 6 ? ['wraith', 'troll', 'wolf', 'goblin'] : index >= 3 ? ['wolf', 'goblin', 'wraith'] : ['wolf', 'goblin'];
      list.push(pick(random, pool));
    }
    enemies.set(index, list);
  }

  return { gear, clues, enemies };
}

function deepRegions() {
  return [5, 6, 7, 8];
}

/** Build the whole world once: quest, placements, and an empty region cache. */
export function createWorld(seed) {
  const quest = chooseQuest(seed);
  const plan = planPlacements(seed, quest);
  return { seed, quest, plan, regions: new Map() };
}

/** The region object, built on first visit from the seed and the region's purpose. */
export function regionOf(world, index) {
  let region = world.regions.get(index);
  if (region === undefined) {
    region = buildRegion(world, index);
    world.regions.set(index, region);
  }
  return region;
}

/** Every floor tile with no item, at least `minDistance` steps from the entry, in seeded order. */
function freeFloorTiles(region, random, minDistance = 0, entry = null) {
  const distances = entry === null ? null : distanceMap(region, entry.x, entry.y);
  const out = [];
  for (let y = 1; y < CFG.regionRows - 1; y += 1) {
    for (let x = 1; x < CFG.regionCols - 1; x += 1) {
      if (region.grid[y][x] !== GLYPH.floor) continue;
      if (region.items.has(keyOf(x, y))) continue;
      if (region.protected.has(keyOf(x, y))) continue;
      if (distances !== null && (distances[y][x] ?? -1) < minDistance) continue;
      out.push({ x, y });
    }
  }
  // A stable shuffle from the region's own stream: placement is deterministic.
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Breadth-first distances over floor and danger tiles from (sx, sy); walls are not crossed. */
export function distanceMap(region, sx, sy) {
  const dist = Array.from({ length: CFG.regionRows }, () => new Array(CFG.regionCols).fill(-1));
  const queue = [[sx, sy]];
  dist[sy][sx] = 0;
  let head = 0;
  while (head < queue.length) {
    const [x, y] = queue[head];
    head += 1;
    for (const dir of Object.values(DIR)) {
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      if (ny < 0 || ny >= CFG.regionRows || nx < 0 || nx >= CFG.regionCols) continue;
      if (dist[ny][nx] !== -1) continue;
      if (!terrainWalkable(region.grid[ny][nx])) continue;
      dist[ny][nx] = dist[y][x] + 1;
      queue.push([nx, ny]);
    }
  }
  return dist;
}

/** Floor, the four danger tiles and the pass mouth can be walked (a danger may refuse the step). */
export function terrainWalkable(tile) {
  return (
    tile === GLYPH.floor ||
    tile === GLYPH.gate ||
    tile === GLYPH.chasm ||
    tile === GLYPH.river ||
    tile === GLYPH.dark ||
    tile === GLYPH.passMouth
  );
}

/** Whether the player could reach every exit and the object with the gear they hold right now. */
export function reachableWithGear(world, region, state, from) {
  const passable = (tile) => {
    if (!terrainWalkable(tile)) return false;
    const need = dangerGear(tile);
    if (need === null) return true;
    return state.gear[need] === true;
  };
  const seen = new Set();
  const queue = [from];
  seen.add(keyOf(from.x, from.y));
  let head = 0;
  while (head < queue.length) {
    const at = queue[head];
    head += 1;
    for (const dir of Object.values(DIR)) {
      const x = at.x + dir.dx;
      const y = at.y + dir.dy;
      const k = keyOf(x, y);
      if (seen.has(k)) continue;
      if (y < 0 || y >= CFG.regionRows || x < 0 || x >= CFG.regionCols) continue;
      if (!passable(region.grid[y][x])) continue;
      seen.add(k);
      queue.push({ x, y });
    }
  }
  for (const exit of region.exits) if (!seen.has(keyOf(exit.ix, exit.iy))) return false;
  if (region.passMouth !== null && !seen.has(keyOf(region.passMouth.x, region.passMouth.y))) return false;
  if (region.object !== null && !seen.has(keyOf(region.object.x, region.object.y))) return false;
  // A change must never strand gear, a rune or the quest object behind an unopenable way.
  for (const [at, item] of region.items) {
    if (item.kind === 'gear' || item.kind === 'clue' || item.kind === 'relic' || item.kind === 'altar' || item.kind === 'beast') {
      if (!seen.has(at)) return false;
    }
  }
  return true;
}

/** Carve the grid: rooms, then L-corridors between room centres and from every exit inward. */
function buildRegion(world, index) {
  const random = makeRandom(world.seed, 'region', index);
  const cols = CFG.regionCols;
  const rows = CFG.regionRows;
  const grid = Array.from({ length: rows }, () => new Array(cols).fill(GLYPH.wall));
  const region = {
    index,
    name: REGION_NAMES[index],
    revision: 1,
    visits: 0,
    grid,
    items: new Map(),
    exits: [],
    entry: { x: 2, y: 2 },
    protected: new Set(),
    mutations: [],
    object: null,
    passMouth: null,
    passMouthInner: null,
    distanceFromEntry: null,
  };

  const rooms = [];
  for (let attempt = 0; attempt < 18 && rooms.length < 6; attempt += 1) {
    const w = randInt(random, 5, 11);
    const h = randInt(random, 4, 6);
    const x = randInt(random, 1, cols - w - 2);
    const y = randInt(random, 1, rows - h - 2);
    const clashes = rooms.some(
      (room) => x < room.x + room.w + 2 && x + w + 2 > room.x && y < room.y + room.h + 2 && y + h + 2 > room.y,
    );
    if (clashes) continue;
    rooms.push({ x, y, w, h, cx: x + Math.floor(w / 2), cy: y + Math.floor(h / 2) });
    carveRoom(grid, x, y, w, h);
  }
  if (rooms.length < 3) {
    rooms.length = 0;
    const fallback = [
      { x: 3, y: 3, w: 10, h: 5 },
      { x: 24, y: 3, w: 10, h: 5 },
      { x: 42, y: 12, w: 10, h: 5 },
      { x: 12, y: 12, w: 12, h: 5 },
    ];
    for (const room of fallback) {
      rooms.push({ ...room, cx: room.x + Math.floor(room.w / 2), cy: room.y + Math.floor(room.h / 2) });
      carveRoom(grid, room.x, room.y, room.w, room.h);
    }
  }
  for (let i = 1; i < rooms.length; i += 1) carveCorridor(grid, rooms[i - 1], rooms[i], random, i % 2 === 0);
  for (let i = 2; i < rooms.length; i += 2) carveCorridor(grid, rooms[i - 2], rooms[i], random, true);

  const edges = neighborsOf(index);
  for (const edge of edges) {
    const dir = directionBetween(index, edge.to);
    const anchor = chooseBorderAnchor(random, dir, region.exits);
    const glyph = GLYPH.exit[dir];
    const inner = { x: anchor.x + DIR[dir].dx * -1, y: anchor.y + DIR[dir].dy * -1 };
    grid[anchor.y][anchor.x] = glyph;
    grid[inner.y][inner.x] = GLYPH.floor;
    const targetRoom = rooms[nearestIndex(inner.x, inner.y, rooms)];
    carveL(grid, inner.x, inner.y, targetRoom.cx, targetRoom.cy, random);
    const exit = { to: edge.to, dir, gate: edge.gate, bx: anchor.x, by: anchor.y, ix: inner.x, iy: inner.y };
    region.exits.push(exit);
    region.protected.add(keyOf(anchor.x, anchor.y));
    region.protected.add(keyOf(inner.x, inner.y));
  }

  // The pass mouth is the way home once the mountain's work is done; region 1 only.
  if (index === CFG.startRegion) {
    let mouth = { x: Math.floor(cols / 2), y: rows - 1 };
    if (grid[mouth.y][mouth.x] !== GLYPH.wall) mouth = { x: 1, y: Math.floor(rows / 2) };
    const inner = { x: mouth.x, y: mouth.y - 1 };
    grid[mouth.y][mouth.x] = GLYPH.passMouth;
    grid[inner.y][inner.x] = GLYPH.floor;
    const room = rooms[nearestIndex(inner.x, inner.y, rooms)];
    carveL(grid, inner.x, inner.y, room.cx, room.cy, random);
    region.passMouth = { x: mouth.x, y: mouth.y };
    region.passMouthInner = { x: inner.x, y: inner.y };
    region.protected.add(keyOf(mouth.x, mouth.y));
    region.protected.add(keyOf(inner.x, inner.y));
  }

  // Every way into the target region is sealed by the quest's traversal gear: the arrival nook's
  // every floor neighbour becomes the gate, so no entrance can slip past it.
  if (index === world.quest.target) {
    const seal = sealTile(world.quest.def.traversal);
    for (const exit of region.exits) {
      for (const dir of Object.values(DIR)) {
        const nx = exit.ix + dir.dx;
        const ny = exit.iy + dir.dy;
        if (nx < 1 || ny < 1 || nx >= CFG.regionCols - 1 || ny >= CFG.regionRows - 1) continue;
        if (grid[ny][nx] !== GLYPH.floor) continue;
        grid[ny][nx] = seal;
        region.protected.add(keyOf(nx, ny));
      }
    }
  }

  region.entry = region.exits.length > 0 ? { x: region.exits[0].ix, y: region.exits[0].iy } : { x: 2, y: 2 };
  region.distanceFromEntry = distanceMap(region, region.entry.x, region.entry.y);

  placeQuestObject(world, region, rooms, random);
  placePlannedItems(world, region, random);
  placeWanderingFoes(world, region, random);
  placeTraps(region, random);
  return region;
}

function carveRoom(grid, x, y, w, h) {
  for (let dy = 0; dy < h; dy += 1) for (let dx = 0; dx < w; dx += 1) grid[y + dy][x + dx] = GLYPH.floor;
}

function carveCorridor(grid, a, b, random, horizontalFirst) {
  if (horizontalFirst) carveL(grid, a.cx, a.cy, b.cx, b.cy, random);
  else carveL(grid, b.cx, b.cy, a.cx, a.cy, random);
}

function carveL(grid, x0, y0, x1, y1, random) {
  const carveH = (y, from, to) => {
    for (let x = Math.min(from, to); x <= Math.max(from, to); x += 1) if (grid[y][x] === GLYPH.wall) grid[y][x] = GLYPH.floor;
  };
  const carveV = (x, from, to) => {
    for (let y = Math.min(from, to); y <= Math.max(from, to); y += 1) if (grid[y][x] === GLYPH.wall) grid[y][x] = GLYPH.floor;
  };
  if (random() < 0.5) {
    carveH(y0, x0, x1);
    carveV(x1, y0, y1);
  } else {
    carveV(x0, y0, y1);
    carveH(y1, x0, x1);
  }
}

function chooseBorderAnchor(random, dir, exits) {
  const used = new Set(exits.map((exit) => keyOf(exit.bx, exit.by)));
  if (dir === 'east' || dir === 'west') {
    const x = dir === 'east' ? CFG.regionCols - 1 : 0;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const y = randInt(random, 2, CFG.regionRows - 3);
      if (!used.has(keyOf(x, y))) return { x, y };
    }
    return { x, y: Math.floor(CFG.regionRows / 2) };
  }
  const y = dir === 'north' ? 0 : CFG.regionRows - 1;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const x = randInt(random, 2, CFG.regionCols - 3);
    if (!used.has(keyOf(x, y))) return { x, y };
  }
  return { x: Math.floor(CFG.regionCols / 2), y };
}

function sealTile(traversal) {
  if (traversal === 'key') return GLYPH.gate;
  if (traversal === 'rope') return GLYPH.river;
  return GLYPH.dark;
}

function placeQuestObject(world, region, rooms, random) {
  if (region.index !== world.quest.target) return;
  const exits = region.exits.map((exit) => ({ x: exit.ix, y: exit.iy }));
  // The object goes in the room whose centre is farthest from every way in.
  let best = rooms[rooms.length - 1] ?? { x: 2, y: 2 };
  let bestScore = -1;
  for (const room of rooms) {
    let score = Infinity;
    for (const exit of exits) score = Math.min(score, Math.abs(room.cx - exit.x) + Math.abs(room.cy - exit.y));
    if (score > bestScore) {
      bestScore = score;
      best = room;
    }
  }
  best = { x: best.cx, y: best.cy };
  if (region.grid[best.y][best.x] !== GLYPH.floor) {
    const spot = freeFloorTiles(region, random, 0)[0];
    if (spot !== undefined) best = spot;
  }
  const objectKind = world.quest.def.object;
  if (objectKind === 'relic') {
    region.items.set(keyOf(best.x, best.y), { kind: 'relic' });
    const guard = adjacentFloor(region, best.x, best.y);
    if (guard !== null) region.items.set(keyOf(guard.x, guard.y), { kind: 'enemy', foe: 'wraith' });
  } else if (objectKind === 'altar') {
    region.items.set(keyOf(best.x, best.y), { kind: 'altar' });
  } else {
    region.items.set(keyOf(best.x, best.y), { kind: 'beast', foe: 'beast' });
  }
  region.object = best;
  region.protected.add(keyOf(best.x, best.y));
}

function adjacentFloor(region, x, y) {
  for (const dir of Object.values(DIR)) {
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (nx < 0 || ny < 0 || nx >= CFG.regionCols || ny >= CFG.regionRows) continue;
    if (region.grid[ny][nx] !== GLYPH.floor) continue;
    if (region.items.has(keyOf(nx, ny))) continue;
    if (region.protected.has(keyOf(nx, ny))) continue;
    return { x: nx, y: ny };
  }
  return null;
}

function placePlannedItems(world, region, random) {
  const gearList = world.plan.gear.get(region.index) ?? [];
  const clues = world.plan.clues.filter((clue) => clue.region === region.index);
  const candidates = freeFloorTiles(region, random, 3, region.entry);
  let cursor = 0;
  const nextTile = () => (cursor < candidates.length ? candidates[cursor++] : null);
  for (const gearId of gearList) {
    const tile = nextTile();
    if (tile === null) break;
    region.items.set(keyOf(tile.x, tile.y), { kind: 'gear', gear: gearId });
    region.protected.add(keyOf(tile.x, tile.y));
  }
  for (const clue of clues) {
    const tile = nextTile();
    if (tile === null) break;
    region.items.set(keyOf(tile.x, tile.y), { kind: 'clue', clue });
    region.protected.add(keyOf(tile.x, tile.y));
  }
}

function placeWanderingFoes(world, region, random) {
  if (region.index === world.quest.target && world.quest.def.object === 'beast') return;
  const list = world.plan.enemies.get(region.index) ?? [];
  const candidates = freeFloorTiles(region, random, 5, region.entry);
  let cursor = 0;
  for (const foe of list) {
    const tile = candidates[cursor++];
    if (tile === undefined) break;
    region.items.set(keyOf(tile.x, tile.y), { kind: 'enemy', foe });
  }
}

function placeTraps(region, random) {
  const candidates = freeFloorTiles(region, random, 6, region.entry);
  const count = Math.min(candidates.length, 1 + (hash32(region.index, 'trap') % 2));
  for (let i = 0; i < count; i += 1) {
    const tile = candidates[i];
    if (tile === undefined) break;
    region.items.set(keyOf(tile.x, tile.y), { kind: 'trap' });
  }
}

/** Place the player at the exit leading back to `fromIndex`, or at the first exit. */
export function arrivalFor(region, fromIndex) {
  // A fresh run starts just inside the pass mouth, not in an exit nook where one step leaves.
  if (fromIndex === region.index && region.passMouthInner !== null) return region.passMouthInner;
  const exit = region.exits.find((candidate) => candidate.to === fromIndex);
  const at = exit ?? region.exits[0];
  if (at === undefined) return { x: 2, y: 2 };
  return { x: at.ix, y: at.iy };
}

/**
 * Step into a region. A revisited region first mutates once: a rift, a rockslide, a deepening
 * dark or a fresh foe, kept only where the player's gear can still reach every exit and the
 * object, so the pass changes but never seals the run off.
 */
export function enterRegion(world, index, fromIndex, state) {
  const region = regionOf(world, index);
  const at = arrivalFor(region, fromIndex);
  const logs = [];
  if (region.visits > 0) {
    region.revision += 1;
    logs.push(...mutateRegion(world, region, state, at));
  }
  region.visits += 1;
  return { region, at, logs };
}

/** A straight rift along the open corridor, so the change reads as a scar and not one tile.
 * @param {object} region
 * @param {{x: number, y: number}} spot
 * @returns {{x: number, y: number}[]}
 */
function scarCells(region, spot) {
  const along = (dx, dy) => {
    const cells = [spot];
    for (let step = 1; step <= 6; step += 1) {
      const x = spot.x + dx * step;
      const y = spot.y + dy * step;
      if (x < 1 || y < 1 || x >= CFG.regionCols - 1 || y >= CFG.regionRows - 1) break;
      if (region.grid[y][x] !== GLYPH.floor) break;
      if (region.protected.has(keyOf(x, y)) || region.items.has(keyOf(x, y))) break;
      cells.push({ x, y });
    }
    return cells;
  };
  const east = along(1, 0);
  const south = along(0, 1);
  return east.length >= south.length ? east : south;
}

/** Paint a short scar if the gear the player holds can still reach every exit and the object.
 * @returns {boolean}
 */
function tryScar(world, region, state, anchor, random, tile, text, logs) {
  const candidates = freeFloorTiles(region, random, 1, anchor).sort(
    (a, b) => Math.abs(a.x - anchor.x) + Math.abs(a.y - anchor.y) - (Math.abs(b.x - anchor.x) + Math.abs(b.y - anchor.y)),
  );
  for (const spot of candidates) {
    const cells = scarCells(region, spot);
    const saved = cells.map((cell) => ({ cell, tile: region.grid[cell.y][cell.x] }));
    for (const cell of cells) region.grid[cell.y][cell.x] = tile;
    if (reachableWithGear(world, region, state, anchor)) {
      region.mutations.push(text);
      logs.push(text);
      return true;
    }
    for (const item of saved) region.grid[item.cell.y][item.cell.x] = item.tile;
  }
  return false;
}

/** A snare on the return, used when a rift or a spread of dark would seal the way.
 * @returns {boolean}
 */
function layReturnTrap(region, random, anchor, logs) {
  const spot = freeFloorTiles(region, random, 1, anchor)[0];
  if (spot === undefined) return false;
  region.items.set(keyOf(spot.x, spot.y), { kind: 'trap' });
  const text = 'Fresh rubble hides a snare that was not here before.';
  region.mutations.push(text);
  logs.push(text);
  return true;
}

/** One visible change to a region the player is re-entering; safe changes only.
 * A rift if the rope can still cross it, otherwise a spread of dark, otherwise a snare.
 * @param {object} world
 * @param {object} region
 * @param {object} state
 * @param {{x: number, y: number}} anchor where the player will arrive
 * @returns {string[]}
 */
export function mutateRegion(world, region, state, anchor = region.entry) {
  const random = makeRandom(world.seed, 'mutate', region.index, region.revision);
  const logs = [];
  const changed = tryScar(world, region, state, anchor, random, GLYPH.chasm, 'A rift has opened. This floor was solid when you left.', logs)
    || tryScar(world, region, state, anchor, random, GLYPH.dark, 'The dark has spread across the floor you crossed.', logs)
    || layReturnTrap(region, random, anchor, logs);

  // A new watcher always fits: a foe does not block a way.
  const spot = freeFloorTiles(region, random, 4, anchor)[0];
  if (spot !== undefined) {
    const foe = pick(random, region.index >= 6 ? ['wraith', 'troll'] : region.index >= 3 ? ['wolf', 'wraith'] : ['wolf', 'goblin']);
    region.items.set(keyOf(spot.x, spot.y), { kind: 'enemy', foe });
    const line = `A ${FOES[foe].name} has moved into the pass since you left.`;
    region.mutations.push(line);
    logs.push(line);
  }
  if (!changed && logs.length === 0) logs.push('The pass is quiet, but the air has changed.');
  return logs;
}

export { keyOf };
