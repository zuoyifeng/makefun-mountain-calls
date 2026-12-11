// One run of the game: the adventurer's health, pack and turn count, the region they stand in,
// and every rule that a step, a bump or a choice sets in motion. The world module builds and
// mutates the pass, quest.js judges the runes, encounter.js fights; this module is the referee.
import { CFG, GLYPH, REGION_NAMES } from './config.js';
import { canClear, consumeGear, dangerGear, hasGear } from './gear.js';
import { activeClue, makeQuest, readClue, verifyCluesInRegion } from './quest.js';
import { encounterAction, startEncounter } from './encounter.js';
import { createWorld, enterRegion as enterWorldRegion, keyOf, regionOf } from './world.js';

const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

/** A fresh run, still on its title screen. */
export function createState(seed) {
  const world = createWorld(seed);
  return {
    seed,
    world,
    quest: makeQuest(world),
    turn: 0,
    hp: CFG.hpMax,
    hpMax: CFG.hpMax,
    gear: {},
    pack: { stone: CFG.stonesAtStart, ration: CFG.rationsAtStart },
    found: [],
    clues: [],
    regionIndex: CFG.startRegion,
    region: null,
    player: { x: 2, y: 2 },
    lastRegion: null,
    visited: new Set(),
    log: [],
    screen: 'title',
    encounter: null,
    outcome: null,
    objective: false,
    returning: false,
    shot: null,
    deathCause: null,
  };
}

export function pushLog(state, ...lines) {
  for (const line of lines) {
    state.log.push(line);
  }
  if (state.log.length > 60) state.log.splice(0, state.log.length - 60);
}

/** Open the run: enter Region 1 and lay the quest before the player. */
export function beginRun(state) {
  state.screen = 'play';
  state.turn = 0;
  state.hp = state.hpMax;
  state.gear = {};
  state.pack = { stone: CFG.stonesAtStart, ration: CFG.rationsAtStart };
  state.found = [];
  state.clues = [];
  state.objective = false;
  state.quest.done = false;
  state.quest.found = false;
  state.encounter = null;
  state.outcome = null;
  state.log = [];
  state.visited = new Set();
  state.world.regions.forEach((region) => {
    region.items.forEach((item) => {
      if (item.kind === 'clue') {
        item.clue.read = false;
        item.clue.verified = null;
      }
    });
  });
  pushLog(
    state,
    `The mountain calls: ${state.quest.call}`,
    'Read the runes, gather the gear they name, then bring the mountain\'s work home to the pass mouth (X) in Region 1.',
  );
  enterRegionAt(state, CFG.startRegion, CFG.startRegion);
}

/** Stand in a region. A revisit mutates it first; the rune checks and quest discovery follow. */
export function enterRegionAt(state, index, fromIndex) {
  const { region, at, logs } = enterWorldRegion(state.world, index, fromIndex, state);
  state.lastRegion = state.regionIndex;
  state.regionIndex = index;
  state.region = region;
  state.player = { x: at.x, y: at.y };
  state.visited.add(index);
  state.returning = logs.length > 0;
  pushLog(state, ...logs);
  pushLog(state, `Region ${index + 1}/9 — ${region.name}.`);

  const verified = verifyCluesInRegion(state, index);
  pushLog(state, ...verified);

  if (index === state.quest.target && !state.quest.found) {
    state.quest.found = true;
    pushLog(state, `This is the region the quest names. ${state.quest.title}.`);
  }
  if (index === state.quest.target) {
    const want = state.quest.traversal;
    if (!hasGear(state, want)) {
      pushLog(state, `The way inward is sealed. ${regionGateText(want)}`);
    }
  }
  return region;
}

function regionGateText(gearId) {
  if (gearId === 'key') return 'An iron gate bars the only way in. (Iron Key required.)';
  if (gearId === 'rope') return 'A swollen ford bars the only way in. (Climbing Rope required.)';
  return 'A lightless passage bars the only way in. (Lantern required.)';
}

/** Travel through an exit tile; the rung between Regions 5 and 8 wants a rope. */
function travel(state, exit) {
  if (exit.gate !== null && !hasGear(state, exit.gate)) {
    pushLog(state, `The ${exit.gate === 'rope' ? 'rung is cut away across a chasm' : 'way is closed'}. (${exit.gate === 'rope' ? 'Climbing Rope' : 'Gear'} required.)`);
    state.turn += 1;
    return false;
  }
  state.turn += 1;
  if (exit.gate === 'rope') pushLog(state, 'You rope the old rung and cut the corner of the pass.');
  enterRegionAt(state, exit.to, state.regionIndex);
  return true;
}

/** One step in a direction: -1, 0 or 1 on each axis. Returns whether a turn was spent. */
export function move(state, dx, dy) {
  if (state.screen !== 'play') return false;
  if (state.encounter !== null) return false;
  const x = state.player.x + dx;
  const y = state.player.y + dy;
  if (y < 0 || y >= CFG.regionRows || x < 0 || x >= CFG.regionCols) {
    pushLog(state, 'The mountain wall refuses.');
    return false;
  }
  const region = state.region;
  const tile = region.grid[y][x];

  if (tile === GLYPH.wall || tile === GLYPH.rubble) {
    pushLog(state, 'Rock. The pass turns you aside.');
    return false;
  }

  const exit = region.exits.find((candidate) => candidate.bx === x && candidate.by === y);
  if (exit !== undefined) return travel(state, exit);

  const need = dangerGear(tile);
  if (need !== null) {
    const clear = canClear(state, tile);
    if (!clear.ok) {
      pushLog(state, clear.text);
      state.turn += 1;
      return false;
    }
    if (tile === GLYPH.gate) region.grid[y][x] = GLYPH.floor;
    state.player = { x, y };
    state.turn += 1;
    pushLog(state, clear.text);
    return checkWalk(state, tile);
  }

  const item = region.items.get(keyOf(x, y));
  if (item !== undefined && (item.kind === 'enemy' || item.kind === 'beast')) {
    state.turn += 1;
    startEncounter(state, item.foe, { x, y });
    return true;
  }

  state.player = { x, y };
  state.turn += 1;

  if (tile === GLYPH.passMouth) {
    if (state.objective) {
      state.quest.done = true;
      state.screen = 'end';
      state.outcome = {
        kind: 'victory',
        cause: 'the pass mouth reached',
        region: 0,
        turn: state.turn,
        quest: state.quest.title,
      };
      pushLog(state, 'You step out of the pass with the mountain\'s work done. The run is won.');
      return true;
    }
    pushLog(state, 'The way out is here, but the mountain\'s work is not done.');
    return true;
  }

  if (item !== undefined) resolveItem(state, item, x, y);
  return checkWalk(state, tile);
}

/** Resolve whatever lay on the tile the adventurer stepped onto. */
function resolveItem(state, item, x, y) {
  const region = state.region;
  if (item.kind === 'gear') {
    region.items.delete(keyOf(x, y));
    if (item.gear === 'stone') {
      state.pack.stone = (state.pack.stone ?? 0) + 2;
      pushLog(state, 'You find a pouch of two throwing stones.');
    } else if (item.gear === 'ration') {
      state.pack.ration = (state.pack.ration ?? 0) + 2;
      pushLog(state, 'You find two trail rations.');
    } else {
      state.gear[item.gear] = true;
      state.found.push(item.gear);
      pushLog(state, `You find the ${item.gear === 'water' ? 'Blessed Water' : item.gear === 'blade' ? 'Silver Blade' : item.gear === 'key' ? 'Iron Key' : item.gear === 'rope' ? 'Climbing Rope' : item.gear === 'lantern' ? 'Lantern' : 'Warding Charm'}.`);
    }
    return;
  }
  if (item.kind === 'clue') {
    region.items.delete(keyOf(x, y));
    const line = readClue(state, item.clue);
    pushLog(state, 'You read a runestone.', line);
    const clue = activeClue(state);
    if (clue !== null && clue.verified === true) pushLog(state, 'A true clue is in the journal: it names the region and both pieces of gear.');
    return;
  }
  if (item.kind === 'relic') {
    region.items.delete(keyOf(x, y));
    state.objective = true;
    pushLog(state, 'You lift the Relic of Vey from its plinth. Carry it back to the pass mouth (X) in Region 1.');
    return;
  }
  if (item.kind === 'altar') {
    if (hasGear(state, 'water')) {
      consumeGear(state, 'water');
      region.items.delete(keyOf(x, y));
      state.objective = true;
      pushLog(state, 'You pour the Blessed Water over the silent bell. The curse breaks; the pass exhales. Return to the pass mouth (X) in Region 1.');
    } else {
      pushLog(state, 'The hollow bell is silent. Blessed Water would break it.');
    }
    return;
  }
  if (item.kind === 'trap') {
    region.items.delete(keyOf(x, y));
    state.hp = clamp(state.hp - 2, 0, state.hpMax);
    if (state.hp <= 0) state.deathCause = 'a snare';
    pushLog(state, 'A snare snaps shut for 2 harm.');
  }
}

/** After a walk, a trap or a sealed tile may have taken the last health. */
function checkWalk(state, tile) {
  if (state.hp <= 0) {
    state.hp = 0;
    state.screen = 'end';
    state.outcome = {
      kind: 'death',
      cause: state.deathCause ?? 'the mountain',
      region: state.regionIndex,
      turn: state.turn,
      quest: state.quest.title,
    };
    pushLog(state, `You fall in ${state.region?.name ?? 'the pass'}. The mountain keeps what it takes.`);
    return false;
  }
  if (tile === GLYPH.trap) pushLog(state, 'You pick your way past the snare.');
  return true;
}

/** Keys that spend a turn outside a fight: eat, or steady the pack. */
export function useRation(state) {
  if (state.screen !== 'play' || state.encounter !== null) return false;
  if ((state.pack.ration ?? 0) <= 0) {
    pushLog(state, 'No trail rations left.');
    return false;
  }
  state.pack.ration -= 1;
  state.hp = clamp(state.hp + 3, 0, state.hpMax);
  state.turn += 1;
  pushLog(state, 'You eat a trail ration and recover 3 health.');
  return true;
}

/** A fight action, routed from input while an encounter is open. */
export function fight(state, action) {
  if (state.encounter === null) return null;
  const result = encounterAction(state, action);
  pushLog(state, ...result.lines);
  return result;
}

/** The pass the end screen summarises. */
export function runSummary(state) {
  return {
    seed: state.seed,
    turns: state.turn,
    regions: state.visited.size,
    gear: state.found.length,
    hp: state.hp,
    quest: state.quest.title,
    objective: state.objective,
    outcome: state.outcome,
  };
}

export { regionOf };
