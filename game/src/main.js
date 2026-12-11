// Boot and the turn loop. A single seed builds one pass and one quest; every key press resolves
// exactly one turn (or one encounter answer) and repaints. ?shot=cover|encounter|return|end with
// &seed=N stages a real frame for the screenshots; ?seed=N alone plays that pass from the title.
import { createInput } from './input.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';
import { beginRun, createState, fight, move, useRation } from './state.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const renderer = createRenderer(canvas);
let state = createState(seed);

function render() {
  renderer.draw(state, state.screen);
  const line =
    state.screen === 'title'
      ? 'When the Mountain Calls. Press space to enter the pass.'
      : state.screen === 'end'
        ? `Run ended. Seed ${state.seed}. ${state.outcome?.kind === 'victory' ? 'The pass is cleared.' : 'Slain by ' + (state.outcome?.cause ?? 'the mountain') + '.'}`
        : `Region ${state.regionIndex + 1} of 9, ${state.region?.name ?? ''}. Health ${state.hp} of ${state.hpMax}. ${state.encounter ? 'Encounter: ' + state.encounter.def.name + '.' : ''}`;
  status.textContent = line;
}

function newRun() {
  const next = Math.floor(Math.random() * 4294967296);
  state = createState(next);
  beginRun(state);
  render();
}

// A small read-only hook for the local screenshot driver and for anyone poking at a run.
window.__mf = {
  get state() {
    return state;
  },
  act: (action) => handle(action),
};

function handle(action) {
  if (state.screen === 'title') {
    if (action.type === 'confirm') beginRun(state);
  } else if (state.screen === 'end') {
    if (action.type === 'newRun' || action.type === 'confirm') {
      newRun();
      return;
    }
    if (action.type === 'title') {
      state = createState(seed);
      state.screen = 'title';
    }
  } else if (state.encounter !== null) {
    if (action.type === 'fight') fight(state, action.action);
    else if (action.fight !== undefined) fight(state, action.fight);
  } else if (action.type === 'move') {
    move(state, action.dx, action.dy);
  } else if (action.type === 'eat') {
    useRation(state);
  }
  render();
}

if (shot !== null) {
  stageShot(shot, state);
  const paint = () => {
    renderer.draw(state, state.screen);
    window.__shotReady = true;
  };
  requestAnimationFrame(paint);
  window.addEventListener('resize', () => {
    window.__shotReady = false;
    requestAnimationFrame(paint);
  });
} else {
  createInput(canvas, handle);
  window.addEventListener('resize', render);
  render();
}
