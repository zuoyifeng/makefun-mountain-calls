// The four screenshot scenes. Each one is the real game: the real seeded pass, the real rune and
// gear rules, the real encounter sheet and the real end screen, only walked forward to a chosen
// moment. ?shot=cover|encounter|return|end&seed=N renders one; a plain load plays from the title.
import { DIR, GLYPH, REGION_NAMES } from './config.js';
import { addGear } from './gear.js';
import { readClue } from './quest.js';
import { beginRun, enterRegionAt, pushLog } from './state.js';
import { startEncounter } from './encounter.js';
import { keyOf } from './world.js';

function adjacentOpen(region, x, y, taken) {
  for (const dir of Object.values(DIR)) {
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (nx < 1 || ny < 1 || nx >= region.grid[0].length - 1 || ny >= region.grid.length - 1) continue;
    if (region.grid[ny][nx] !== GLYPH.floor) continue;
    if (region.items.has(keyOf(nx, ny))) continue;
    if (taken.has(keyOf(nx, ny))) continue;
    return { x: nx, y: ny };
  }
  return null;
}

function keepOnly(state, lines) {
  state.log = lines.slice();
}

/** The cover: the true clue proven, the gear it names in hand, and the sealed way in plain sight.
 * @param {object} state
 */
function stageCover(state) {
  state.turn = 187;
  state.hp = 8;
  state.pack = { stone: 2, ration: 1 };
  for (const id of [state.quest.traversal, state.quest.action, 'rope', 'charm', 'lantern']) addGear(state, id);
  const trueClue = state.world.plan.clues.find((clue) => clue.true);
  const proof = readClue(state, trueClue);
  enterRegionAt(state, state.quest.target, Math.max(0, state.quest.target - 1));
  keepOnly(state, [
    proof,
    `True clue: ${REGION_NAMES[state.quest.target]}, region ${state.quest.target + 1}.`,
    'The seal stays shut until the named gear is used.',
  ]);
  state.shot = { name: 'cover' };
}

/** One ordinary encounter, fully telegraphed, with the five live consequences spelled out.
 * @param {object} state
 */
function stageEncounter(state) {
  state.turn = 211;
  state.hp = 7;
  state.pack = { stone: 2, ration: 1 };
  for (const id of ['lantern', 'key', 'rope', 'blade', 'charm']) addGear(state, id);
  const trueClue = state.world.plan.clues.find((clue) => clue.true);
  readClue(state, trueClue);
  enterRegionAt(state, 4, 3);
  const at = adjacentOpen(state.region, state.player.x, state.player.y, new Set()) ?? { x: state.player.x, y: state.player.y };
  const enc = startEncounter(state, 'wolf', at);
  enc.tell = 'lunge';
  enc.hp = 6;
  enc.maxHp = 6;
  enc.rage = 0;
  enc.exposed = false;
  enc.guard = 0;
  enc.adds = 0;
  keepOnly(state, [
    'Ordinary fight, not the quest beast. It telegraphs a LUNGE.',
    'Feint baits it. Brace soaks it. A stone steals the turn.',
  ]);
  state.shot = { name: 'encounter' };
}

/** The return: stepping back into a region the run has already crossed, changed.
 * @param {object} state
 */
function stageReturn(state) {
  state.turn = 268;
  state.hp = 6;
  state.pack = { stone: 1, ration: 1 };
  for (const id of ['lantern', 'key', 'rope', 'blade', 'charm']) addGear(state, id);
  const trueClue = state.world.plan.clues.find((clue) => clue.true);
  readClue(state, trueClue);
  enterRegionAt(state, 1, 0);
  enterRegionAt(state, 2, 1);
  enterRegionAt(state, 3, 2);
  enterRegionAt(state, 4, 3);
  enterRegionAt(state, 3, 4);
  const mutation = state.region.mutations.slice(-2);
  keepOnly(state, [
    'You turn back. The pass is not the one you crossed.',
    ...(mutation.length > 0 ? mutation : ['The pass is quiet, but the air has changed.']),
  ]);
  state.returning = true;
  state.shot = { name: 'return' };
}

/** The run's end: a death, its cause, the seed's quest and the run's tally. */
function stageEnd(state) {
  state.turn = 214;
  for (const id of ['lantern', 'key']) addGear(state, id);
  enterRegionAt(state, 1, 0);
  enterRegionAt(state, 2, 1);
  enterRegionAt(state, 3, 2);
  enterRegionAt(state, 4, 3);
  state.hp = 0;
  state.objective = false;
  state.quest.found = true;
  state.deathCause = 'a Grey Wolf';
  state.screen = 'end';
  state.outcome = {
    kind: 'death',
    cause: 'a Grey Wolf',
    region: 4,
    turn: 214,
    quest: state.quest.title,
  };
  keepOnly(state, [
    'A Grey Wolf bars the way — it crouches to LUNGE.',
    'You brace, but the second wolf joins the fight.',
    'The lunge lands. You fall in The Weeping Wall.',
  ]);
  state.shot = { name: 'end' };
}

/** Stage one scene (cover by default) and return the screen to paint. */
export function stageShot(name, state) {
  beginRun(state);
  if (name === 'encounter') stageEncounter(state);
  else if (name === 'return') stageReturn(state);
  else if (name === 'end') stageEnd(state);
  else stageCover(state);
  return state.screen;
}
