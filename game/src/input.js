// Keyboard and pointer input, translated into game actions. Arrow keys, WASD and HJKL move one
// turn at a time; the fight keys are A/B/F/I/R; Space confirms. Nothing here changes the state:
// it hands a plain action to the loop, which decides what the action means on the current screen.

const MOVES = {
  ArrowUp: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 },
  ArrowLeft: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 },
  KeyW: { dx: 0, dy: -1 },
  KeyS: { dx: 0, dy: 1 },
  KeyA: { dx: -1, dy: 0 },
  KeyD: { dx: 1, dy: 0 },
  KeyK: { dx: 0, dy: -1 },
  KeyJ: { dx: 0, dy: 1 },
  KeyH: { dx: -1, dy: 0 },
  KeyL: { dx: 1, dy: 0 },
};

const CONFIRM = new Set(['Space', 'Enter', 'NumpadEnter']);
const NEW_RUN = new Set(['KeyN']);
const TITLE = new Set(['KeyT']);
/** In a fight, A doubles as attack; the other fight keys have no walking meaning. */
const FIGHT_ONLY = { KeyB: 'brace', KeyF: 'feint', KeyI: 'item', KeyR: 'retreat' };

/** The action a key stands for, or null. A move action carries its fight meaning when it has one. */
export function actionForKey(event) {
  if (CONFIRM.has(event.code)) return { type: 'confirm' };
  if (NEW_RUN.has(event.code)) return { type: 'newRun' };
  if (TITLE.has(event.code)) return { type: 'title' };
  if (event.code === 'KeyE') return { type: 'eat' };
  if (Object.prototype.hasOwnProperty.call(FIGHT_ONLY, event.code)) return { type: 'fight', action: FIGHT_ONLY[event.code] };
  const move = MOVES[event.code];
  if (move !== undefined) {
    const action = { type: 'move', dx: move.dx, dy: move.dy };
    if (event.code === 'KeyA') action.fight = 'attack';
    return action;
  }
  return null;
}

/**
 * Wire the browser's input to `onAction`. The callback receives one action per key press or click
 * and the game loop ignores an action the current screen does not use.
 */
export function createInput(target, onAction) {
  window.addEventListener('keydown', (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const action = actionForKey(event);
    if (action === null) return;
    event.preventDefault();
    onAction(action);
  });
  target.addEventListener('pointerdown', () => onAction({ type: 'confirm' }));
}
