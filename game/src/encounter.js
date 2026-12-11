// Ordinary encounters, where the tactical choice lives. Every foe telegraphs its next move one
// turn ahead, and the five answers each pay off differently: attack races it, brace soaks it,
// feint baits an aggressive tell into a winded opening, a thrown stone steals a turn, retreat
// buys distance at a risk. The hints under each option are computed from the live state, so the
// choice is always informed. The outcome (health, turns, items, a foe that flees) changes with it.
import { CFG, FOES, TELLS } from './config.js';
import { hash32 } from './rng.js';
import { keyOf } from './world.js';

const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));

/** What the player's next plain attack would do right now. Never mutates the encounter. */
export function predictedDamage(state, enc) {
  let damage = CFG.baseAttack;
  if (state.gear.blade === true) damage += CFG.bladeBonus;
  if (enc.foeId === 'wraith' && state.gear.lantern === true) damage += 3;
  if (enc.foeId === 'beast' && state.gear.blade !== true) damage = 1;
  if (enc.exposed) damage *= 2;
  if (enc.guard > 0) damage = Math.max(1, Math.floor(damage / 2));
  if (enc.dodge) damage = 0;
  return damage;
}

/** The harm the telegraphed move will do this turn if nothing changes. */
export function predictedIncoming(state, enc) {
  if (enc.stunned) return 0;
  let harm = TELLS[enc.tell].harm + enc.rage + enc.adds;
  if (state.gear.charm === true && !enc.charmUsed) harm = Math.max(0, harm - 2);
  return harm;
}

/** Start a fight on the tile the player tried to enter. */
export function startEncounter(state, foeId, at) {
  const def = FOES[foeId];
  const enc = {
    foeId,
    def,
    hp: def.hp,
    maxHp: def.hp,
    tell: 'snap',
    exposed: false,
    stunned: false,
    guard: 0,
    rage: 0,
    adds: 0,
    reinforcementIn: 0,
    dodge: false,
    brace: 0,
    charmUsed: false,
    turn: 0,
    over: false,
    at,
    log: [],
    hint: '',
  };
  enc.tell = chooseTell(state, enc);
  state.encounter = enc;
  enc.log.push(`The ${def.name} bars the way — ${TELLS[enc.tell].text}.`);
  return enc;
}

/** A deterministic next tell: low health makes a foe desperate; the beast rages as it wounds. */
function chooseTell(state, enc) {
  const tells = enc.def.tells;
  if (enc.hp <= 2 && tells.includes('flee')) return 'flee';
  if (enc.foeId === 'beast' && enc.hp <= enc.maxHp / 2 && tells.includes('maul')) return 'maul';
  const rolls = hash32(state.seed, 'tell', enc.foeId, enc.turn, enc.hp);
  return tells[rolls % tells.length];
}

/** The five options with live consequences, short enough to fit the encounter sheet.
 * @param {object} state
 * @param {object} enc
 * @returns {string[]}
 */
export function encounterHints(state, enc) {
  const tell = TELLS[enc.tell];
  const harm = predictedIncoming(state, enc);
  const damage = predictedDamage(state, enc);
  const via = [];
  if (enc.foeId === 'beast' && state.gear.blade !== true) via.push('hide turns it');
  else if (state.gear.blade === true) via.push('blade');
  if (enc.foeId === 'wraith' && state.gear.lantern === true) via.push('lantern');
  const viaText = via.length > 0 ? ` (${via.join(', ')})` : '';
  const attack = enc.dodge
    ? '[A] Attack   MISS — it is out of phase'
    : `[A] Attack   ${damage} harm${viaText}${enc.exposed ? ' x2' : ''}${enc.guard > 0 ? ' halved' : ''}`;
  const brace = tell.harm > 0
    ? `[B] Brace    take ${Math.max(0, harm - 3)}, not ${harm}`
    : '[B] Brace    hold — it is not striking';
  const feint = tell.kind === 'attack'
    ? '[F] Feint    bait it: no hit, next blow x2'
    : tell.kind === 'guard'
      ? '[F] Feint    break the guard, leave it open'
      : `[F] Feint    a ${enc.tell} will not be baited`;
  const stones = state.pack.stone ?? 0;
  const rations = state.pack.ration ?? 0;
  const item = stones > 0
    ? `[I] Item     stone x${stones}: it loses this turn`
    : rations > 0
      ? '[I] Item     no stones; ration heals 3, it still acts'
      : '[I] Item     pack empty — nothing to use';
  const retreat = enc.foeId === 'beast'
    ? '[R] Retreat  the beast may not let you go'
    : '[R] Retreat  slip away, or eat the tell';
  return [attack, brace, feint, item, retreat];
}

/** Resolve one player action. Returns { ended, victory, lines }. */
export function encounterAction(state, action) {
  const enc = state.encounter;
  if (enc === null || enc.over) return { ended: true, victory: false, lines: [] };
  enc.turn += 1;
  const lines = [];
  let ended = false;
  let victory = false;

  if (action === 'attack') {
    if (enc.dodge) {
      lines.push('You swing through empty air; it flickers away.');
      enc.dodge = false;
    } else {
      const damage = Math.max(1, Math.floor(
        (CFG.baseAttack + (state.gear.blade === true ? CFG.bladeBonus : 0) + (enc.foeId === 'wraith' && state.gear.lantern === true ? 3 : 0)) * (enc.exposed ? 2 : 1),
      ));
      const real = enc.foeId === 'beast' && state.gear.blade !== true ? 1 : enc.guard > 0 ? Math.max(1, Math.floor(damage / 2)) : damage;
      enc.hp -= real;
      enc.guard = Math.max(0, enc.guard - 1);
      enc.exposed = false;
      lines.push(
        real === 0
          ? `Your blow glances off the ${enc.def.name}.`
          : `You strike the ${enc.def.name} for ${real} harm.` +
            (enc.foeId === 'beast' && state.gear.blade !== true ? ' Its hide turns the blade.' : ''),
      );
      if (enc.hp <= 0) {
        victory = true;
        ended = true;
        lines.push(...winFight(state, enc));
      }
    }
    if (!ended) lines.push(...enemyTurn(state, enc));
  } else if (action === 'brace') {
    enc.brace = 3;
    lines.push('You set your feet and brace.');
    lines.push(...enemyTurn(state, enc));
  } else if (action === 'feint') {
    const tell = TELLS[enc.tell];
    if (tell.kind === 'attack') {
      enc.exposed = true;
      enc.stunned = true;
      lines.push(`You feint; it overcommits to the ${enc.tell} and stumbles wide.`);
    } else if (tell.kind === 'guard') {
      enc.guard = 0;
      enc.exposed = true;
      enc.stunned = true;
      lines.push('You slap its guard aside; it is open.');
    } else {
      lines.push(`You feint, but a ${enc.tell} will not be baited.`);
      lines.push(...enemyTurn(state, enc));
    }
  } else if (action === 'item') {
    if ((state.pack.stone ?? 0) > 0) {
      state.pack.stone -= 1;
      enc.stunned = true;
      lines.push('Your stone cracks home; it reels and loses its turn.');
    } else if ((state.pack.ration ?? 0) > 0) {
      state.pack.ration -= 1;
      state.hp = clamp(state.hp + 3, 0, CFG.hpMax);
      lines.push('You eat a ration and recover 3 health.');
      lines.push(...enemyTurn(state, enc));
    } else {
      lines.push('Your pack is empty of stones and rations.');
    }
  } else if (action === 'retreat') {
    const chance = hash32(state.seed, 'retreat', enc.turn, state.turn) % 100;
    if (chance < 65) {
      ended = true;
      state.encounter = null;
      state.log.push(`You slip away from the ${enc.def.name}.`);
      return { ended, victory, lines };
    }
    lines.push(`You fail to break away — ${enc.def.name} presses in.`);
    lines.push(...enemyTurn(state, enc));
  } else {
    return { ended: false, victory: false, lines: [] };
  }

  if (state.hp <= 0) return { ended: true, victory: false, lines };
  if (ended) return { ended, victory, lines };
  enc.tell = chooseTell(state, enc);
  enc.hint = TELLS[enc.tell].text;
  return { ended: false, victory: false, lines };
}

/** The foe's telegraphed move, then the next telegraph is drawn. */
function enemyTurn(state, enc) {
  const lines = [];
  if (enc.stunned) {
    lines.push(`The ${enc.def.name} cannot answer this turn.`);
    enc.stunned = false;
    enc.brace = 0;
    return lines;
  }
  const tell = TELLS[enc.tell];
  if (tell.kind === 'attack') {
    let harm = tell.harm + enc.rage + enc.adds;
    if (enc.brace > 0) harm = Math.max(0, harm - enc.brace);
    if (state.gear.charm === true && !enc.charmUsed) {
      harm = Math.max(0, harm - 2);
      enc.charmUsed = true;
    }
    if (harm === 0) lines.push(`The ${enc.tell} glances off your guard.`);
    else {
      state.hp = clamp(state.hp - harm, 0, CFG.hpMax);
      lines.push(`The ${enc.tell} lands for ${harm} harm.`);
    }
  } else if (tell.kind === 'guard') {
    enc.guard = 1;
    lines.push('It raises its guard against your next blow.');
  } else if (tell.kind === 'focus') {
    enc.rage += 1;
    lines.push('It finds its measure; its next blows will bite deeper.');
  } else if (tell.kind === 'call') {
    enc.reinforcementIn = 2;
    lines.push('It calls into the pass — something answers.');
  } else if (tell.kind === 'dodge') {
    enc.dodge = true;
    lines.push('It flickers out of phase, ready to slip your next blow.');
  } else if (tell.kind === 'fear') {
    state.hp = clamp(state.hp - 1, 0, CFG.hpMax);
    lines.push('The wail saps 1 health from your nerve.');
  } else if (tell.kind === 'rage') {
    enc.rage += 1;
    lines.push('It swells with rage; its next blow will be heavier.');
  } else if (tell.kind === 'flee') {
    if (enc.hp <= 2) {
      enc.over = true;
      state.encounter = null;
      state.log.push(`The ${enc.def.name} breaks and flees into the pass.`);
      return lines;
    }
    state.hp = clamp(state.hp - 1, 0, CFG.hpMax);
    lines.push('It feints a retreat, then snaps at you for 1 harm.');
  }
  enc.brace = 0;
  if (enc.reinforcementIn > 0) {
    enc.reinforcementIn -= 1;
    if (enc.reinforcementIn === 0 && enc.adds < 2) {
      enc.adds += 1;
      lines.push('A second foe joins the fight: every blow now lands harder.');
    }
  }
  if (state.hp <= 0) {
    enc.over = true;
    state.encounter = null;
    state.screen = 'end';
    state.outcome = {
      kind: 'death',
      cause: `a ${enc.def.name}`,
      region: state.regionIndex,
      turn: state.turn,
      quest: state.quest.title,
    };
    state.log.push(`You fall to the ${enc.def.name} in ${state.region?.name ?? 'the pass'}.`);
  }
  return lines;
}

/** Clear the tile, mark the quest object if it was the beast, and roll a small bit of loot. */
function winFight(state, enc) {
  const lines = [`The ${enc.def.name} falls.`];
  state.region.items.delete(keyOf(enc.at.x, enc.at.y));
  state.encounter = null;
  enc.over = true;
  if (enc.foeId === 'beast') {
    state.objective = true;
    lines.push('The high vault is clear. Return to the pass mouth in Region 1.');
  } else {
    const roll = hash32(state.seed, 'loot', state.turn, enc.foeId) % 3;
    if (roll === 0) {
      state.pack.stone = (state.pack.stone ?? 0) + 1;
      lines.push('It carried a throwing stone.');
    } else if (roll === 1) {
      state.pack.ration = (state.pack.ration ?? 0) + 1;
      lines.push('Its pack held a trail ration.');
    }
  }
  return lines;
}
