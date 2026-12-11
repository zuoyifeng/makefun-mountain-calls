// Gear: what the adventurer carries, what each blocked tile asks for, and how the pack is read.
// Tools are kept once found; water is a quest key spent at the altar; stones and rations count.
import { DANGER_GEAR, DANGER_NAME, GEAR, GLYPH } from './config.js';

/** Whether the pack holds the tool (or water) with this id. */
export function hasGear(state, id) {
  return state.gear[id] === true;
}

/** Map glyphs are the tiles the player steps on; the catalogues are keyed by danger name. */
const DANGER_BY_GLYPH = {
  [GLYPH.gate]: 'gate',
  [GLYPH.chasm]: 'chasm',
  [GLYPH.river]: 'river',
  [GLYPH.dark]: 'dark',
};

/** Danger name for a map glyph, or null when the tile is open ground.
 * @param {string} tile
 * @returns {string | null}
 */
export function dangerKind(tile) {
  return Object.prototype.hasOwnProperty.call(DANGER_BY_GLYPH, tile) ? DANGER_BY_GLYPH[tile] : null;
}

/** Gear id that clears this glyph, or null for open ground.
 * @param {string} tile
 * @returns {string | null}
 */
export function dangerGear(tile) {
  const kind = dangerKind(tile);
  return kind === null ? null : DANGER_GEAR[kind];
}

/** Human name of a blocked glyph, for the log line.
 * @param {string} tile
 * @returns {string}
 */
export function dangerName(tile) {
  const kind = dangerKind(tile);
  return kind === null ? 'blocked way' : (DANGER_NAME[kind] ?? 'blocked way');
}

/**
 * Whether the pack can clear the blocked tile and what that costs. Returns
 * { ok, gear, text }: `text` is what the player is told either way.
 */
export function canClear(state, tile) {
  const id = dangerGear(tile);
  if (id === null) return { ok: true, gear: null, text: '' };
  const tool = GEAR[id];
  if (hasGear(state, id)) return { ok: true, gear: tool, text: `You use the ${tool.name}.` };
  return { ok: false, gear: tool, text: `The ${dangerName(tile)} bars the way. (${tool.name} required.)` };
}

/** Add a tool or a single quest item to the pack. A second find does not list it twice.
 * @param {object} state
 * @param {string} id
 * @returns {boolean} true when the pack newly gained it
 */
export function addGear(state, id) {
  if (state.gear[id] === true) return false;
  state.gear[id] = true;
  state.found.push(id);
  return true;
}

/** Spend the one-shot quest item (blessed water) when it is used. */
export function consumeGear(state, id) {
  if (state.gear[id] !== true) return false;
  state.gear[id] = false;
  return true;
}

/** Add counted consumables. */
export function addCount(state, id, count = 1) {
  state.pack[id] = (state.pack[id] ?? 0) + count;
}

/** Spend one of a counted consumable; returns false when none is left. */
export function useCount(state, id) {
  if ((state.pack[id] ?? 0) <= 0) return false;
  state.pack[id] -= 1;
  return true;
}

export function countOf(state, id) {
  return state.pack[id] ?? 0;
}

/** Rows for the right-hand gear panel: a fixed order so the panel reads the same every turn. */
export const GEAR_ORDER = ['key', 'rope', 'lantern', 'blade', 'charm', 'water'];

/** A labelled cell such as `[k] Iron Key` or `[ ] Water`; counters get `x2`. */
export function gearToken(state, id) {
  const def = GEAR[id];
  if (def.kind === 'count') {
    const n = countOf(state, id);
    return `${def.glyph}:${def.name} x${n}`;
  }
  const owned = hasGear(state, id);
  return `${owned ? def.glyph : ' '} ${def.name}${owned ? '' : ' (—)'}`;
}

/** The legend line shown under the log: every glyph the map can show, in one screen width. */
export function legendLine() {
  return (
    `${GLYPH.player} you ${GLYPH.wall} wall ${GLYPH.gate} gate ${GLYPH.chasm} chasm ${GLYPH.river} ford ` +
    `${GLYPH.dark} dark ${GLYPH.gear} gear ${GLYPH.clue} rune ${GLYPH.enemy} foe ${GLYPH.trap} trap ` +
    `${GLYPH.relic} relic ${GLYPH.altar} altar ${GLYPH.beast} beast ${GLYPH.passMouth} exit`
  );
}
