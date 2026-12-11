// Drawing only: the run's state in, ASCII cells out. Everything on screen is drawn on a fixed
// 100x40 character grid with a monospace font, so the map, the journal panel, the encounter sheet
// and the run's end all read like one page of a terminal. Colours carry meaning, glyphs carry more.
import {
  CFG,
  COLOR,
  CREDITS,
  GLYPH,
  REGION_NAMES,
  SCREEN,
  SUBTITLE,
  TELLS,
  TITLE,
} from './config.js';
import { encounterHints, predictedIncoming } from './encounter.js';
import { countOf, GEAR_ORDER, hasGear, legendLine } from './gear.js';
import { activeClue, questHint, questProgress } from './quest.js';
import { neighborsOf } from './world.js';

/** Truncate to a cell width without splitting a word when a space is near the edge. */
function clip(text, width) {
  if (text.length <= width) return text;
  const cut = text.slice(0, width);
  const space = cut.lastIndexOf(' ');
  return space > width * 0.6 ? cut.slice(0, space) : cut;
}

/** Wrap a line to `width` cells; words longer than the width are hard-cut. */
function wrap(text, width) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (word.length > width) {
      if (line !== '') lines.push(line);
      for (let i = 0; i < word.length; i += width) lines.push(word.slice(i, i + width));
      line = '';
      continue;
    }
    if (line === '') line = word;
    else if (line.length + 1 + word.length <= width) line += ` ${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line !== '') lines.push(line);
  return lines.length === 0 ? [''] : lines;
}

function hpBar(hp, hpMax, width = 10) {
  const full = Math.max(0, Math.round((hp / hpMax) * width));
  return `[${'#'.repeat(full)}${'-'.repeat(width - full)}] ${hp}/${hpMax}`;
}

function titleCase(text) {
  return text.toUpperCase();
}

/** The glyph and tool that seal the quest region's way in.
 * @param {string} traversal
 * @returns {string}
 */
function sealLabel(traversal) {
  if (traversal === 'key') return '+ Iron Key';
  if (traversal === 'rope') return '~ Rope';
  return '% Lantern';
}

/** The colour of a bare terrain glyph. */
function terrainColor(tile) {
  switch (tile) {
    case GLYPH.wall:
    case GLYPH.rubble:
      return COLOR.wall;
    case GLYPH.gate:
      return COLOR.gate;
    case GLYPH.chasm:
      return COLOR.chasm;
    case GLYPH.river:
      return COLOR.river;
    case GLYPH.dark:
      return COLOR.dark;
    case GLYPH.passMouth:
      return COLOR.quest;
    case GLYPH.exit.north:
    case GLYPH.exit.south:
    case GLYPH.exit.west:
    case GLYPH.exit.east:
      return COLOR.accent;
    default:
      return COLOR.floor;
  }
}

/** An item's glyph and colour, drawn over the floor. */
function itemFace(item) {
  switch (item.kind) {
    case 'gear':
      return { glyph: GLYPH.gear, color: COLOR.gear };
    case 'clue':
      return { glyph: GLYPH.clue, color: COLOR.clue };
    case 'enemy':
      return { glyph: GLYPH.enemy, color: COLOR.enemy };
    case 'trap':
      return { glyph: GLYPH.trap, color: COLOR.trap };
    case 'relic':
      return { glyph: GLYPH.relic, color: COLOR.quest };
    case 'altar':
      return { glyph: GLYPH.altar, color: COLOR.quest };
    case 'beast':
      return { glyph: GLYPH.beast, color: COLOR.enemy };
    default:
      return { glyph: '?', color: COLOR.dim };
  }
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, cellW: 10, cellH: SCREEN.cellH };

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
    context.font = SCREEN.font;
    context.textBaseline = 'middle';
    view.cellW = Math.max(6, context.measureText('M').width);
    view.cellH = SCREEN.cellH;
    const totalW = view.cellW * SCREEN.cols;
    const totalH = view.cellH * SCREEN.rows;
    view.scale = Math.min(canvas.width / totalW, canvas.height / totalH);
    view.x = (canvas.width - totalW * view.scale) / 2;
    view.y = (canvas.height - totalH * view.scale) / 2;
  }

  /** One cell of text at grid column `cx`, row `cy`. */
  function put(cx, cy, text, color = COLOR.ink) {
    context.fillStyle = color;
    context.textAlign = 'left';
    context.fillText(text, cx * view.cellW, (cy + 0.5) * view.cellH);
  }

  function putRight(cxRight, cy, text, color = COLOR.ink) {
    context.fillStyle = color;
    context.textAlign = 'right';
    context.fillText(text, cxRight * view.cellW, (cy + 0.5) * view.cellH);
  }

  /** A one-cell-wide ASCII frame. */
  function boxAt(x, y, w, h, color = COLOR.border) {
    const top = `+${'-'.repeat(w - 2)}+`;
    const side = `|${' '.repeat(w - 2)}|`;
    put(x, y, top, color);
    for (let row = 1; row < h - 1; row += 1) put(x, y + row, side, color);
    put(x, y + h - 1, top, color);
  }

  function clearCells(x, y, w, h) {
    context.fillStyle = COLOR.backdrop;
    context.fillRect(x * view.cellW, y * view.cellH, w * view.cellW, h * view.cellH);
  }

  function drawHeader(state) {
    const title = state.shot?.banner ?? TITLE;
    const width = clip(title, SCREEN.cols - 4);
    const left = Math.floor((SCREEN.cols - width.length) / 2);
    put(left, 0, width, COLOR.title);
    const sub = state.region === null ? SUBTITLE : `${SUBTITLE} — seed ${state.seed}`;
    const subLeft = Math.floor((SCREEN.cols - sub.length) / 2);
    put(Math.max(1, subLeft), 1, clip(sub, SCREEN.cols - 2), COLOR.dim);
  }

  /** The region map, its exits, and the player on it. */
  function drawMap(state) {
    const region = state.region;
    const map = SCREEN.map;
    boxAt(map.box.x, map.box.y, map.box.w, map.box.h, COLOR.border);
    const head = state.returning
      ? ` R${region.index + 1}/9 ${titleCase(region.name)} — PASS CHANGED `
      : ` R${region.index + 1}/9 ${titleCase(region.name)} `;
    put(map.box.x + 2, map.box.y, clip(head, map.box.w - 4), state.returning ? COLOR.changed : COLOR.accent);

    for (let y = 0; y < CFG.regionRows; y += 1) {
      for (let x = 0; x < CFG.regionCols; x += 1) {
        const tile = region.grid[y][x];
        let glyph = tile;
        let color = terrainColor(tile);
        const item = region.items.get(`${x},${y}`);
        if (item !== undefined) {
          const face = itemFace(item);
          glyph = face.glyph;
          color = face.color;
        }
        if (state.player.x === x && state.player.y === y) {
          glyph = GLYPH.player;
          color = COLOR.player;
        }
        put(map.x + x, map.y + y, glyph, color);
      }
    }

    const exits = neighborsOf(region.index)
      .map((edge) => `R${edge.to + 1}${edge.gate === null ? '' : '*'}`)
      .join(' ');
    const parts = [];
    if (region.index === state.quest.target) parts.push(`SEAL ${sealLabel(state.quest.traversal)}`);
    parts.push(`EXITS ${exits}`);
    if (region.passMouth !== null) parts.push('X pass mouth');
    if (neighborsOf(region.index).some((edge) => edge.gate !== null)) parts.push('* gear-gated');
    const foot = ` ${parts.join('  ·  ')} `;
    put(map.box.x + 2, map.box.y + map.box.h - 1, clip(foot, map.box.w - 4), COLOR.dim);
  }

  /** The right-hand journal: seed, region, quest, true clue, gear, health. */
  function drawPanel(state) {
    const panel = SCREEN.panel;
    const width = panel.w - 2;
    boxAt(panel.box.x, panel.box.y, panel.box.w, panel.box.h, COLOR.border);
    const rows = [];
    const add = (text, color) => rows.push({ text, color });
    add('WHEN THE MOUNTAIN CALLS', COLOR.title);
    add(`SEED ${state.seed}   TURN ${state.turn}`, COLOR.dim);
    add(`REGION ${state.regionIndex + 1}/9  ${titleCase(state.region.name)}`, COLOR.accent);
    add('QUEST', COLOR.dim);
    for (const text of wrap(state.quest.title, width).slice(0, 2)) add(text, COLOR.ink);
    add(questProgress(state), state.objective ? COLOR.good : COLOR.dim);
    const held = hasGear(state, state.quest.traversal);
    add(`${sealLabel(state.quest.traversal)} ${held ? 'HELD' : 'MISSING'}`, held ? COLOR.good : COLOR.bad);
    const clue = activeClue(state);
    if (clue === null) {
      add('CLUE — none read', COLOR.dim);
      add('Find a ? runestone.', COLOR.dim);
    } else {
      const tag = clue.verified === true ? 'CLUE — TRUE' : clue.verified === false ? 'CLUE — FALSE' : 'CLUE — UNVERIFIED';
      const color = clue.verified === true ? COLOR.good : clue.verified === false ? COLOR.bad : COLOR.clue;
      add(tag, color);
      for (const text of wrap(clue.text, width).slice(0, 2)) add(text, COLOR.ink);
    }
    add('GEAR', COLOR.dim);
    const labels = { key: 'Key', rope: 'Rope', lantern: 'Lamp', blade: 'Blade', charm: 'Charm', water: 'Water' };
    const tokens = GEAR_ORDER.map((id) => `${hasGear(state, id) ? '[' + id[0] + ']' : '[-]'}${labels[id]}`);
    tokens.push(`s${countOf(state, 'stone')}`, `f${countOf(state, 'ration')}`);
    for (const text of wrap(tokens.join(' '), width).slice(0, 2)) add(text, COLOR.gear);
    add(`HP ${hpBar(state.hp, state.hpMax, 10)}`, state.hp <= 3 ? COLOR.bad : COLOR.good);
    const limit = Math.min(rows.length, panel.h - 1);
    for (let i = 0; i < limit; i += 1) put(panel.x, panel.y + i, clip(rows[i].text, width), rows[i].color);
  }

  /** The lower narrative log with the nine-region pass map on its right. */
  function drawLog(state) {
    const log = SCREEN.log;
    boxAt(log.box.x, log.box.y, log.box.w, log.box.h, COLOR.border);
    const leftWidth = 61;
    const wrapped = [];
    for (const text of state.log.slice(-12)) for (const row of wrap(text, leftWidth)) wrapped.push(row);
    const shown = wrapped.slice(-log.h);
    for (let i = 0; i < shown.length; i += 1) {
      const color = i === shown.length - 1 ? COLOR.ink : COLOR.logText;
      put(log.x, log.y + i, clip(shown[i], leftWidth), color);
    }
    const sepX = log.box.x + log.box.w - 34;
    for (let i = 0; i < log.h; i += 1) put(sepX, log.y + i, '|', COLOR.border);
    drawPassMap(state, sepX + 2, log.y);
  }

  function drawPassMap(state, x, y) {
    put(x, y, 'PASS — NINE REGIONS', COLOR.dim);
    const grid = [
      '  7 - 8 - 9',
      '  |   |    ',
      '  6 - 5 - 4',
      '          |',
      '  1 - 2 - 3',
    ];
    for (let i = 0; i < grid.length; i += 1) put(x, y + 1 + i, grid[i], COLOR.panel);
    // Replace each region digit with @ for the current one and . for seen ones.
    for (let index = 0; index < 9; index += 1) {
      const digit = String(index + 1);
      const pos = findPassCell(x, y, grid, digit);
      if (pos === null) continue;
      if (index === state.regionIndex) put(pos.x, pos.y, GLYPH.player, COLOR.player);
      else if (state.visited.has(index)) put(pos.x, pos.y, digit, COLOR.accent);
      else put(pos.x, pos.y, digit, COLOR.dim);
    }
    put(x, y + 6, '@ you  1-9 region  * gated', COLOR.dim);
  }

  function findPassCell(x, y, grid, digit) {
    for (let row = 0; row < grid.length; row += 1) {
      const col = grid[row].indexOf(digit);
      if (col !== -1) return { x: x + col, y: y + 1 + row };
    }
    return null;
  }

  function drawLegend() {
    put(1, SCREEN.legendRow, clip(legendLine(), SCREEN.cols - 2), COLOR.dim);
  }

  function drawCredits(row = SCREEN.creditRow) {
    put(1, row, clip(CREDITS, SCREEN.cols - 2), COLOR.dim);
  }

  /** The tactical encounter sheet, drawn over the map while a fight is open. */
  function drawEncounter(state) {
    const enc = state.encounter;
    const area = SCREEN.encounter;
    clearCells(area.x - 1, area.y - 1, area.w + 2, area.h + 2);
    boxAt(area.x, area.y, area.w, area.h, COLOR.enemy);
    const width = area.w - 2;
    let row = area.y + 1;
    const line = (text, color = COLOR.panel) => {
      put(area.x + 1, row, clip(text, width), color);
      row += 1;
    };

    const incoming = predictedIncoming(state, enc);
    const charm = state.gear.charm === true && !enc.charmUsed && TELLS[enc.tell].harm > 0;
    line(`ENCOUNTER — ${titleCase(enc.def.name)}`, COLOR.enemy);
    line(`FOE ${hpBar(enc.hp, enc.maxHp, 10)}  rage ${enc.rage}  adds ${enc.adds}`, COLOR.ink);
    line(`TELL: ${TELLS[enc.tell].text} — ${incoming} harm${charm ? ' (charm -2)' : ''}`, COLOR.changed);
    line(`YOU @  HP ${hpBar(state.hp, state.hpMax, 8)}  stones ${countOf(state, 'stone')}  food ${countOf(state, 'ration')}`, state.hp <= 3 ? COLOR.bad : COLOR.ink);
    line('CHOOSE — the hints are live:', COLOR.dim);
    const hints = encounterHints(state, enc);
    const colors = [COLOR.ink, COLOR.river, COLOR.good, COLOR.gate, COLOR.dim];
    for (let i = 0; i < hints.length; i += 1) line(hints[i], colors[i]);
    line('');
    const tail = [];
    for (const text of state.log.slice(-8)) for (const part of wrap(text, width)) tail.push(part);
    for (const text of tail.slice(-4)) line(text, COLOR.logText);
    line('A attack   B brace   F feint   I item   R retreat', COLOR.accent);
  }

  function drawEnd(state) {
    const box = { x: 10, y: 5, w: 80, h: 28 };
    clearCells(box.x - 1, box.y - 1, box.w + 2, box.h + 2);
    boxAt(box.x, box.y, box.w, box.h, COLOR.border);
    const width = box.w - 6;
    const x = box.x + 3;
    let row = box.y + 3;
    const line = (text, color = COLOR.panel) => {
      put(x, row, clip(text, width), color);
      row += 1;
    };
    const centered = (text, color) => {
      const left = box.x + Math.floor((box.w - text.length) / 2);
      put(Math.max(box.x + 1, left), row, clip(text, box.w - 2), color);
      row += 1;
    };

    centered(TITLE, COLOR.title);
    row += 1;
    const outcome = state.outcome ?? { kind: 'death', cause: 'the mountain', region: state.regionIndex, turn: state.turn };
    centered(outcome.kind === 'victory' ? 'THE PASS IS CLEARED' : 'DEATH ENDS THE RUN', outcome.kind === 'victory' ? COLOR.good : COLOR.bad);
    centered(
      outcome.kind === 'victory' ? 'You carried the mountain\'s work home.' : `SLAIN BY ${titleCase(outcome.cause)} — ${REGION_NAMES[outcome.region]} R${outcome.region + 1}`,
      COLOR.ink,
    );
    row += 1;
    line(`SEED         ${state.seed}`, COLOR.ink);
    line(`Turns        ${outcome.turn}`, COLOR.ink);
    line(`Regions      ${state.visited.size} of 9 crossed`, COLOR.ink);
    line(`Gear found   ${state.found.length}${state.found.length > 0 ? ` (${state.found.join(', ')})` : ''}`, COLOR.ink);
    line(`Health       ${state.hp} of ${state.hpMax}`, state.hp <= 0 ? COLOR.bad : COLOR.good);
    row += 1;
    line(`Quest        ${state.quest.title}`, COLOR.quest);
    line(`Progress     ${questProgress(state)}`, state.objective ? COLOR.good : COLOR.dim);
    line(questHint(state), COLOR.logText);
    row += 1;
    for (const text of wrap(outcome.kind === 'victory' ? 'The pass lets you go. The nine regions settle behind you.' : 'Death ends the run. The mountain keeps what it takes.', width)) line(text, COLOR.dim);
    row += 1;
    line('N new pass     T title', COLOR.accent);
    row += 1;
    for (const text of wrap(CREDITS, width)) line(text, COLOR.dim);
  }

  function drawTitle(state) {
    clearCells(0, 0, SCREEN.cols, SCREEN.rows);
    drawHeader(state);
    const motif = [
      '              /\\',
      '             /  \\',
      '            / /\\ \\',
      '           / /  \\ \\',
      '          / /    \\ \\',
      '         /_/______\\_\\',
    ];
    const mx = 8;
    const my = 10;
    for (let i = 0; i < motif.length; i += 1) put(mx, my + i, motif[i], COLOR.wall);
    put(30, my + 1, TITLE, COLOR.title);
    put(30, my + 3, SUBTITLE, COLOR.dim);
    put(30, my + 5, `seed ${state.seed}  ·  ${state.quest.title}`, COLOR.quest);
    put(30, my + 7, 'One @. Nine connected regions. One quest.', COLOR.ink);
    put(30, my + 8, 'Turn-based. Death ends the run.', COLOR.ink);
    put(30, my + 11, 'Press SPACE to enter the pass', COLOR.accent);
    put(30, my + 12, 'Arrows/WASD move   e eat   A/B/F/I/R in a fight', COLOR.dim);
    drawLegend();
    drawCredits();
  }

  /** Paint one frame. */
  function draw(state, screen) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = COLOR.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    context.font = SCREEN.font;
    context.textBaseline = 'middle';

    if (screen === 'title') {
      drawTitle(state);
      return;
    }
    drawHeader(state);
    if (screen === 'end') {
      drawEnd(state);
      return;
    }
    drawMap(state);
    drawPanel(state);
    drawLog(state);
    if (state.encounter !== null) drawEncounter(state);
    drawLegend();
    drawCredits();
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, resize };
}
