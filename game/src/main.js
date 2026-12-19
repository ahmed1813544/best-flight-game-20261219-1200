// Karakoram Courier — the game loop and its screens.
// One job: own the screens (title, flying, paused, over), read the input,
// step the sortie and hand each frame to the renderer.

import { MISSIONS } from './config.js';
import { clicked, createInput, held, pressed } from './input.js';
import { createSortie, stepSortie } from './physics.js';
import { drawFrame } from './render.js';
import { stageShot } from './shots.js';
import { createSound, ensureSound, toggleMute, updateSound } from './sound.js';

const STEP = 1 / 60;
const DEFAULT_SEED = 7;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const input = createInput(canvas);
const sound = createSound();

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seed = Number(params.get('seed')) || DEFAULT_SEED;

let screen = 'title'; // title | fly | paused | over
let sortie = createSortie(0, seed);
let selectedMission = 0;
let accumulator = 0;
let lastTime = performance.now();

/** Read the live controls into the shape the physics step takes. */
function readControls() {
  const pitch = (held(input, 'pitchUp') ? 1 : 0) - (held(input, 'pitchDown') ? 1 : 0);
  const roll = (held(input, 'rollRight') ? 1 : 0) - (held(input, 'rollLeft') ? 1 : 0);
  return {
    pitch,
    roll,
    throttleUp: held(input, 'throttleUp'),
    throttleDown: held(input, 'throttleDown'),
  };
}

/** Start a fresh sortie on the selected mission. */
function startMission(index) {
  selectedMission = index;
  sortie = createSortie(index, seed);
  screen = 'fly';
  accumulator = 0;
  ensureSound(sound);
}

/** The title screen's mission cards, as the renderer laid them out. */
let titleCards = [];

function titleClick() {
  if (!clicked(input)) return false;
  for (const card of titleCards) {
    if (input.mouse.x >= card.x && input.mouse.x <= card.x + card.w
      && input.mouse.y >= card.y && input.mouse.y <= card.y + card.h) {
      selectedMission = card.index;
      return true;
    }
  }
  return false;
}

function updateTitle() {
  if (pressed(input, 'mission1')) selectedMission = 0;
  if (pressed(input, 'mission2')) selectedMission = 1;
  if (pressed(input, 'mission3')) selectedMission = 2;
  if (titleClick()) {
    // A card was clicked: select it; a second click starts it.
    if (pressed(input, 'confirm')) startMission(selectedMission);
    return;
  }
  if (clicked(input)) startMission(selectedMission);
  if (pressed(input, 'confirm')) startMission(selectedMission);
}

function updateFly(dt) {
  if (pressed(input, 'pause')) {
    screen = 'paused';
    return;
  }
  stepSortie(sortie, readControls(), dt);
  if (sortie.over) screen = 'over';
  if (pressed(input, 'restart')) startMission(selectedMission);
}

function updateOver() {
  if (pressed(input, 'restart')) startMission(selectedMission);
  if (pressed(input, 'mission1')) startMission(0);
  if (pressed(input, 'mission2')) startMission(1);
  if (pressed(input, 'mission3')) startMission(2);
}

function frame(now) {
  const elapsed = Math.min((now - lastTime) / 1000, 0.25);
  lastTime = now;

  if (pressed(input, 'mute')) toggleMute(sound);

  if (screen === 'title') {
    updateTitle();
  } else if (screen === 'fly') {
    accumulator += elapsed;
    while (accumulator >= STEP) {
      updateFly(STEP);
      accumulator -= STEP;
      if (screen !== 'fly') break;
    }
  } else if (screen === 'paused') {
    if (pressed(input, 'pause')) screen = 'fly';
    if (pressed(input, 'restart')) startMission(selectedMission);
  } else if (screen === 'over') {
    updateOver();
  }

  const ui = {
    screen,
    missions: MISSIONS,
    selectedMission,
    mouse: input.mouse,
    cards: titleCards,
  };
  drawFrame(ctx, sortie, ui);
  titleCards = ui.cards ?? titleCards;
  updateSound(sound, sortie.plane.throttle, sortie.plane.speed);

  const plane = sortie.plane;
  statusEl.textContent = screen === 'fly'
    ? `Altitude ${Math.round(plane.y)} metres, speed ${Math.round(plane.speed * 3.6)} kilometres per hour, rings ${plane.ringsHit} of ${sortie.mission.rings}, fuel ${Math.round(plane.fuel)} percent.`
    : screen === 'over'
      ? `${sortie.result === 'landed' ? 'Sortie complete' : 'Crashed'}, score ${plane.score}.`
      : 'Karakoram Courier. Choose a mission to fly.';

  requestAnimationFrame(frame);
}

// A screenshot scene (?shot=...) renders one staged frame and stops: the
// shot is a still of the real game, not a recording.
if (shotName) {
  const staged = stageShot(shotName, seed);
  sortie = staged.sortie;
  screen = staged.screen;
  selectedMission = staged.selectedMission;
  const ui = {
    screen,
    missions: MISSIONS,
    selectedMission,
    mouse: input.mouse,
    cards: [],
  };
  drawFrame(ctx, sortie, ui);
} else {
  requestAnimationFrame(frame);
}
