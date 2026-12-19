// Karakoram Courier — keyboard and mouse input.
// One job: remember which keys are down and where the mouse clicked, so the
// game loop only ever asks "is this control active right now?"

const KEYMAP = {
  ArrowUp: 'pitchUp',
  ArrowDown: 'pitchDown',
  ArrowLeft: 'rollLeft',
  ArrowRight: 'rollRight',
  KeyW: 'throttleUp',
  KeyS: 'throttleDown',
  ShiftLeft: 'throttleUp',
  ControlLeft: 'throttleDown',
  ShiftRight: 'throttleUp',
  ControlRight: 'throttleDown',
  KeyR: 'restart',
  KeyP: 'pause',
  KeyM: 'mute',
  Enter: 'confirm',
  Digit1: 'mission1',
  Digit2: 'mission2',
  Digit3: 'mission3',
  Numpad1: 'mission1',
  Numpad2: 'mission2',
  Numpad3: 'mission3',
};

/** Create the input state and bind it to the window and canvas. */
export function createInput(canvas) {
  const input = {
    held: Object.create(null), // control name -> true while its key is down
    pressed: Object.create(null), // control name -> true once, consumed by the game
    mouse: { x: 0, y: 0, clicked: false },
  };

  function onKey(event, down) {
    const name = KEYMAP[event.code];
    if (!name) return;
    event.preventDefault();
    if (down && !input.held[name]) input.pressed[name] = true;
    input.held[name] = down;
  }

  window.addEventListener('keydown', (event) => onKey(event, true));
  window.addEventListener('keyup', (event) => onKey(event, false));
  window.addEventListener('blur', () => {
    input.held = Object.create(null);
  });

  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    input.mouse.y = ((event.clientY - rect.top) / rect.height) * canvas.height;
  });
  canvas.addEventListener('mousedown', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouse.x = ((event.clientX - rect.left) / rect.width) * canvas.width;
    input.mouse.y = ((event.clientY - rect.top) / rect.height) * canvas.height;
    input.mouse.clicked = true;
  });

  return input;
}

/** True while the named control is held down. */
export function held(input, name) {
  return !!input.held[name];
}

/** True once after the named control was pressed; clears on read. */
export function pressed(input, name) {
  const was = !!input.pressed[name];
  if (was) input.pressed[name] = false;
  return was;
}

/** True once after the mouse was clicked; clears on read. */
export function clicked(input) {
  const was = input.mouse.clicked;
  input.mouse.clicked = false;
  return was;
}
