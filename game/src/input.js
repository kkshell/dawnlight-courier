// Keyboard and mouse: arrows/WASD fly her, Shift/Ctrl and the wheel work the
// throttle, holding the mouse steers toward the pointer. One-shot keys are
// queued as actions for the main loop (pause, camera, gear, drop, ...).
import { clamp } from './util.js';

export function createInput(canvas) {
  const keys = new Set();
  const actions = [];
  const mouse = { x: -100, y: -100, down: false, wheel: 0 };

  const GAME_KEYS = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE',
  ]);

  window.addEventListener('keydown', (event) => {
    if (GAME_KEYS.has(event.code)) event.preventDefault();
    if (event.repeat) return;
    keys.add(event.code);
    const action = {
      KeyP: 'pause', Escape: 'pause', KeyC: 'camera', KeyG: 'gear',
      KeyM: 'mute', KeyR: 'restart', Enter: 'confirm', Space: 'space',
      Digit1: 'mission-0', Digit2: 'mission-1', Digit3: 'mission-2', Digit4: 'mission-3',
    }[event.code];
    if (action) actions.push(action);
  });
  window.addEventListener('keyup', (event) => keys.delete(event.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('mousemove', (event) => {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
  });
  canvas.addEventListener('mousedown', (event) => {
    mouse.x = event.clientX;
    mouse.y = event.clientY;
    mouse.down = true;
    actions.push('click');
  });
  window.addEventListener('mouseup', () => { mouse.down = false; });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    mouse.wheel += event.deltaY < 0 ? 1 : -1;
  }, { passive: false });

  // Continuous flight controls for this frame. width/height for mouse steer.
  function readControls(width, height) {
    const has = (...codes) => codes.some((c) => keys.has(c));
    let pitch = (has('ArrowUp', 'KeyW') ? 1 : 0) - (has('ArrowDown', 'KeyS') ? 1 : 0);
    let roll = (has('ArrowRight', 'KeyD') ? 1 : 0) - (has('ArrowLeft', 'KeyA') ? 1 : 0);
    const rudder = (has('KeyE') ? 1 : 0) - (has('KeyQ') ? 1 : 0);
    if (mouse.down) {
      // Steer toward the pointer: offset from centre becomes pitch and bank.
      roll = clamp((mouse.x - width / 2) / (width * 0.30), -1, 1);
      pitch = clamp((height * 0.52 - mouse.y) / (height * 0.30), -1, 1);
    }
    let throttleDelta = 0;
    if (has('ShiftLeft', 'ShiftRight', 'Equal')) throttleDelta += 0.55;
    if (has('ControlLeft', 'ControlRight', 'Minus')) throttleDelta -= 0.55;
    throttleDelta += mouse.wheel * 0.16;
    mouse.wheel = 0;
    return {
      pitch, roll, rudder, throttleDelta,
      brake: has('Space', 'KeyB'),
    };
  }

  return { keys, actions, mouse, readControls };
}
