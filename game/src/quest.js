// The seeded quest: which of the three calls this pass makes, the one true clue among three
// runestones, and the moment the mountain's work is done. A lantern's light reveals a rune's
// seal, and standing in the region a rune names proves or breaks it, so truth is earned.
import { GEAR, QUESTS, REGION_NAMES } from './config.js';

/** The quest record a run is built around. */
export function makeQuest(world) {
  const def = QUESTS[world.quest.id];
  return {
    id: def.id,
    target: world.quest.target,
    title: def.title,
    object: def.object,
    traversal: def.traversal,
    action: def.action,
    call: def.call,
    done: false,
  };
}

/** The three runestones the world plan scatters, each with its truth left to be discovered. */
export function makeClues(world) {
  return world.plan.clues.map((clue) => ({
    id: clue.id,
    region: clue.region,
    true: clue.true,
    text: clue.text,
    read: false,
    verified: null,
  }));
}

/** Read a runestone: a lantern shows the hidden seal at once; without one the claim is unproven. */
export function readClue(state, clue) {
  if (clue.verified === undefined) clue.verified = null;
  if (!clue.read) {
    clue.read = true;
    state.clues.push(clue);
  }
  if (state.gear.lantern === true) {
    clue.verified = clue.true;
    return clue.true
      ? 'Lantern-light finds the hidden seal: this rune is TRUE.'
      : 'Lantern-light finds a cracked seal: this rune is FALSE.';
  }
  return 'The rune is old and cold. Its seal stays dark without lantern-light.';
}

/** Standing in a region proves what the runes say about it: the object is here or it is not. */
export function verifyCluesInRegion(state, regionIndex) {
  const lines = [];
  for (const clue of state.clues) {
    if (clue.verified !== null) continue;
    if (clue.region !== regionIndex) continue;
    clue.verified = clue.true;
    if (clue.true) lines.push(`The rune was right: ${REGION_NAMES[regionIndex]} holds the ${objectName(state)}.`);
    else lines.push(`The rune was false: nothing of the ${objectName(state)} is in ${REGION_NAMES[regionIndex]}.`);
  }
  return lines;
}

/** The clue the panel should show: the proven truth first, then the newest unproven claim. */
export function activeClue(state) {
  const proven = state.clues.filter((clue) => clue.verified === true);
  if (proven.length > 0) return proven[proven.length - 1];
  const unproven = state.clues.filter((clue) => clue.verified === null);
  if (unproven.length > 0) return unproven[unproven.length - 1];
  return state.clues.length > 0 ? state.clues[state.clues.length - 1] : null;
}

export function objectName(state) {
  if (state.quest.object === 'relic') return 'relic';
  if (state.quest.object === 'altar') return 'hollow bell';
  return 'beast';
}

/** What the quest row reads under its title. */
export function questProgress(state) {
  if (state.quest.done) return 'done — carry it home';
  if (state.quest.object === 'relic') return state.objective ? 'relic carried' : 'relic not yet found';
  if (state.quest.object === 'altar') return state.objective ? 'curse broken' : 'curse unbroken';
  return state.objective ? 'beast driven out' : 'beast still abroad';
}

/** The one line that tells the player what finishing this quest takes. */
export function questHint(state) {
  const def = QUESTS[state.quest.id];
  return `${GEAR[def.traversal].name} opens the way; ${def.actionUse}.`;
}

/** Mark the quest's object handled. Beast victory and relic pickup call this too. */
export function completeObjective(state, how) {
  if (state.objective) return [];
  state.objective = true;
  const lines = [`The mountain's work is done: ${how}. Return to the pass mouth in Region 1.`];
  if (state.regionIndex === 0 && state.region?.passMouth) lines.push('The pass mouth is close. Step onto X to leave.');
  return lines;
}
