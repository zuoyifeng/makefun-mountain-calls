// Every tuning number, glyph, colour, name and catalogue in one place. The world is a 3x3
// grid of nine connected mountain regions; each region is a 56x20 ASCII map. The screen is a
// fixed 100x40 character grid scaled to the window, so no rule depends on the display size.

export const CFG = {
  regionCols: 56,
  regionRows: 20,
  startRegion: 0,
  hpMax: 10,
  stonesAtStart: 1,
  rationsAtStart: 1,
  sightRadius: 7,
  baseAttack: 2,
  bladeBonus: 2,
  charmGuard: 1,
};

/** Screen layout: a 100x40 character grid, 12x18 logical pixels a cell. */
export const SCREEN = {
  cols: 100,
  rows: 40,
  cellW: 12,
  cellH: 20,
  width: 1200,
  height: 800,
  font: '19px Menlo, Consolas, "DejaVu Sans Mono", monospace',
  map: { x: 2, y: 3, w: 56, h: 20, box: { x: 1, y: 2, w: 58, h: 22 } },
  panel: { x: 61, y: 3, w: 36, h: 20, box: { x: 60, y: 2, w: 38, h: 22 } },
  log: { x: 2, y: 27, w: 95, h: 9, box: { x: 1, y: 26, w: 97, h: 11 } },
  encounter: { x: 2, y: 3, w: 56, h: 20 },
  legendRow: 37,
  creditRow: 38,
};

/** One glyph per terrain or actor; the legend at the foot of every screen names them. */
export const GLYPH = {
  wall: '#',
  floor: '.',
  player: '@',
  gate: '+',
  chasm: '=',
  river: '~',
  dark: '%',
  gear: '$',
  clue: '?',
  enemy: 'E',
  trap: '!',
  relic: 'R',
  altar: 'C',
  beast: 'B',
  passMouth: 'X',
  rubble: 'x',
  exit: { north: '^', south: 'v', west: '<', east: '>' },
};

export const COLOR = {
  backdrop: '#0b0e13',
  ink: '#d7dee8',
  dim: '#6d798a',
  wall: '#2f3a4a',
  floor: '#5b7186',
  gate: '#e0a94a',
  chasm: '#b04a4a',
  river: '#4a86b0',
  dark: '#8a5ab0',
  gear: '#5ad0a0',
  clue: '#63b8e8',
  enemy: '#e06a52',
  trap: '#c04848',
  quest: '#f2d24c',
  player: '#ffffff',
  good: '#7ee08a',
  bad: '#e06a52',
  panel: '#c9d4e2',
  border: '#39485c',
  title: '#f2d24c',
  accent: '#5ad0a0',
  logText: '#aeb9c8',
  changed: '#e0a94a',
};

/** Nine contiguous regions, each named for a place on the pass, in the order the snake crosses them. */
export const REGION_NAMES = [
  'The Low Gate',
  'Fernwater Ford',
  'The Ashen Stair',
  'Hollow Bell',
  'The Weeping Wall',
  'Old Cairn',
  'The Dark Choir',
  'Raven Shelf',
  'The Summit Vault',
];

/** The 3x3 layout, indexed by region number 1..9: column and row, row 0 at the top. */
export const REGION_GRID = [
  { col: 0, row: 2 },
  { col: 1, row: 2 },
  { col: 2, row: 2 },
  { col: 2, row: 1 },
  { col: 1, row: 1 },
  { col: 0, row: 1 },
  { col: 0, row: 0 },
  { col: 1, row: 0 },
  { col: 2, row: 0 },
];

/** The snake crosses all nine regions in order; the extra rung makes a loop for the return trip. */
export const REGION_EDGES = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [4, 7],
];

export const DIR = { north: { dx: 0, dy: -1 }, south: { dx: 0, dy: 1 }, west: { dx: -1, dy: 0 }, east: { dx: 1, dy: 0 } };

/** Gear: tools are permanent, water is spent at the altar, stones and rations are counted consumables. */
export const GEAR = {
  key: { id: 'key', glyph: 'k', name: 'Iron Key', kind: 'tool', blurb: 'opens iron gates' },
  rope: { id: 'rope', glyph: 'r', name: 'Climbing Rope', kind: 'tool', blurb: 'crosses chasms and fords' },
  lantern: { id: 'lantern', glyph: 'l', name: 'Lantern', kind: 'tool', blurb: 'lights dark ways; wraiths fear it' },
  blade: { id: 'blade', glyph: 'b', name: 'Silver Blade', kind: 'tool', blurb: '+2 harm; cuts the beast' },
  charm: { id: 'charm', glyph: 'c', name: 'Warding Charm', kind: 'tool', blurb: 'soaks the first harm of a fight' },
  water: { id: 'water', glyph: 'w', name: 'Blessed Water', kind: 'quest', blurb: 'breaks the hollow curse' },
  stone: { id: 'stone', glyph: 's', name: 'Stone', kind: 'count', blurb: 'stuns a foe for one turn' },
  ration: { id: 'ration', glyph: 'f', name: 'Trail Ration', kind: 'count', blurb: 'restores 3 health' },
};

/** Which gear opens which blocked terrain. Both a chasm and a ford want the rope. */
export const DANGER_GEAR = { gate: 'key', chasm: 'rope', river: 'rope', dark: 'lantern' };

export const DANGER_NAME = { gate: 'iron gate', chasm: 'chasm', river: 'raging ford', dark: 'lightless passage' };

/** Ordinary foes and the beast. Each tell is telegraphed one turn before it lands. */
export const FOES = {
  wolf: { id: 'wolf', name: 'Grey Wolf', hp: 6, dmg: 2, tells: ['lunge', 'snap', 'circle', 'howl'] },
  goblin: { id: 'goblin', name: 'Goblin Scout', hp: 5, dmg: 2, tells: ['stab', 'guard', 'rock', 'flee'] },
  wraith: { id: 'wraith', name: 'Marsh Wraith', hp: 5, dmg: 3, tells: ['drain', 'flicker', 'wail'] },
  troll: { id: 'troll', name: 'Cave Troll', hp: 9, dmg: 4, tells: ['smash', 'guard', 'roar'] },
  beast: { id: 'beast', name: 'The Beast of the Pass', hp: 12, dmg: 4, tells: ['maul', 'bellow', 'charge'] },
};

/** Tell text, and whether the tell is aggressive (a feint can bait it), defensive, or support. */
export const TELLS = {
  lunge: { text: 'crouches to LUNGE', kind: 'attack', harm: 4 },
  snap: { text: 'snaps low', kind: 'attack', harm: 2 },
  circle: { text: 'circles, looking for an opening', kind: 'focus', harm: 0 },
  howl: { text: 'throws back its head to HOWL', kind: 'call', harm: 0 },
  stab: { text: 'coils for a STAB', kind: 'attack', harm: 2 },
  guard: { text: 'raises its guard', kind: 'guard', harm: 0 },
  rock: { text: 'readies a thrown ROCK', kind: 'attack', harm: 2 },
  flee: { text: 'looks for a way out', kind: 'flee', harm: 0 },
  drain: { text: 'reaches out to DRAIN you', kind: 'attack', harm: 3 },
  flicker: { text: 'flickers out of phase', kind: 'dodge', harm: 0 },
  wail: { text: 'begins a WAIL that saps nerve', kind: 'fear', harm: 0 },
  smash: { text: 'winds up a SMASH', kind: 'attack', harm: 5 },
  roar: { text: 'ROARS, swelling with rage', kind: 'rage', harm: 0 },
  maul: { text: 'rears to MAUL', kind: 'attack', harm: 5 },
  bellow: { text: 'BELLOWS, shaking the pass', kind: 'rage', harm: 0 },
  charge: { text: 'lowers its head to CHARGE', kind: 'attack', harm: 3 },
};

/** The three seeded quests. traversal is what opens the target region; action is what finishes it. */
export const QUESTS = {
  relic: {
    id: 'relic',
    title: 'Recover the Relic of Vey',
    object: 'relic',
    traversal: 'key',
    action: 'lantern',
    actionUse: 'lantern-light wounds the wraith that guards it',
    call: 'The relic waits beyond an iron gate, in a vault a wraith has claimed.',
  },
  curse: {
    id: 'curse',
    title: 'Break the Curse of the Hollow Bell',
    object: 'altar',
    traversal: 'lantern',
    action: 'water',
    actionUse: 'blessed water breaks the bell-curse',
    call: 'A bell that does not ring has cursed the pass; its altar sits in a lightless choir.',
  },
  beast: {
    id: 'beast',
    title: 'Drive the Beast from the Pass',
    object: 'beast',
    traversal: 'rope',
    action: 'blade',
    actionUse: 'only a silver blade cuts its hide',
    call: 'A beast has taken the high vault; the ford below it is too wide to swim.',
  },
};

/** Nine evenly spaced seeds spread the three quests and both gates across the region graph. */
export const QUEST_ORDER = ['relic', 'curse', 'beast'];

export const TITLE = 'WHEN THE MOUNTAIN CALLS';
export const SUBTITLE = 'an original ASCII roguelike of the nine-region pass';
export const CREDITS =
  'Original ASCII glyphs, maps and encounters. Engine: vanilla JS + Canvas. No third-party assets.';
