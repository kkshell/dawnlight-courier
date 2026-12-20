// Dawnlight Courier — main loop and state machine. Title (live valley
// backdrop, mission cards), flying, pause, debrief and crash screens; chase
// and cockpit cameras; deterministic ?shot= scenes for screenshots.
import { clamp, lerp, wrapAngle } from './util.js';
import { HOME_FIELD, MEADOW_STRIP, terrainHeight } from './world.js';
import { newPlane, stepPlane, serviceAtHome } from './flight-model.js';
import { MISSIONS, startMission, stepMission, dropCrate, stepCrate, currentStep } from './missions.js';
import {
  makeCamera, drawSky, drawTerrain, drawStrips, drawObjects, drawRing,
  drawSmoke, drawDropTarget, drawCrate, drawPlaneShadow,
} from './render-scene.js';
import { drawChasePlane, drawCockpit } from './aircraft.js';
import { drawHud, drawTitle, drawPause, drawDebrief, drawCrash } from './hud.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const input = createInput(canvas);
const audio = createAudio();

const game = {
  state: 'title',           // title | flying | paused | complete | crashed
  selectedMission: 0,
  plane: newPlane(),
  run: startMission(MISSIONS[0]),
  camera: 'chase',          // chase | cockpit
  time: 0,
  buttons: [],
  mouse: input.mouse,
  camHeading: 0, camPitch: 0, camRoll: 0,
  shot: new URLSearchParams(location.search).get('shot'),
  serviced: false,
};
window.dawnlight = game;

let width = 1280, height = 800;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  width = window.innerWidth;
  height = window.innerHeight;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
window.addEventListener('resize', resize);
resize();

function startSortie(index) {
  game.selectedMission = index;
  game.plane = newPlane();
  game.run = startMission(MISSIONS[index]);
  game.plane.fuel = MISSIONS[index].fuel;
  game.camera = 'chase';
  game.camHeading = 0;
  game.camPitch = 0;
  game.camRoll = 0;
  game.serviced = false;
  game.state = 'flying';
  statusLine.textContent = `${MISSIONS[index].name} started. Throttle up with Shift.`;
}

function toTitle() {
  game.state = 'title';
  game.plane = scenicPlane(game.time);
  game.run = startMission(MISSIONS[game.selectedMission]);
}

// The title backdrop: she circles the valley on her own at dawn.
function scenicPlane(time) {
  const plane = newPlane();
  const a = time * 0.045 + 2.2;
  plane.x = Math.cos(a) * 620;
  plane.z = -420 + Math.sin(a) * 780;
  plane.y = terrainHeight(plane.x, plane.z) + 300;
  plane.heading = wrapAngle(Math.atan2(-Math.sin(a) * 620, -Math.cos(a) * 780) + Math.PI);
  plane.roll = 0.30;
  plane.pitch = 0.03;
  plane.speed = 56;
  plane.throttle = 0.72;
  plane.onGround = false;
  plane.gearDown = false;
  return plane;
}

function handleAction(action) {
  audio.ensureStarted();
  if (action === 'click') {
    const hit = [...game.buttons].reverse().find((b) =>
      input.mouse.x >= b.x && input.mouse.x <= b.x + b.w &&
      input.mouse.y >= b.y && input.mouse.y <= b.y + b.h);
    if (hit) { audio.play('click'); handleAction(hit.action); }
    return;
  }
  if (action.startsWith('mission-')) {
    const index = Number(action.slice(8));
    if (game.state === 'title') game.selectedMission = index;
    return;
  }
  switch (action) {
    case 'confirm':
      if (game.state === 'title') startSortie(game.selectedMission);
      else if (game.state === 'complete' || game.state === 'crashed') startSortie(game.selectedMission);
      break;
    case 'pause':
      if (game.state === 'flying') game.state = 'paused';
      else if (game.state === 'paused') game.state = 'flying';
      break;
    case 'resume':
      if (game.state === 'paused') game.state = 'flying';
      break;
    case 'camera':
      if (game.state === 'flying') game.camera = game.camera === 'chase' ? 'cockpit' : 'chase';
      break;
    case 'gear':
      if (game.state === 'flying' && !game.plane.onGround) {
        game.plane.gearDown = !game.plane.gearDown;
        say(game.plane.gearDown ? 'Gear down.' : 'Gear up — she is cleaner now.');
      }
      break;
    case 'mute': {
      const muted = audio.toggleMute();
      say(muted ? 'Sound off.' : 'Sound on.');
      break;
    }
    case 'space':
      if (game.state === 'flying' && dropCrate(game.run, game.plane)) audio.play('drop-away');
      break;
    case 'restart':
    case 'again':
      if (game.state !== 'title') startSortie(game.selectedMission);
      break;
    case 'title':
      toTitle();
      break;
    default:
      break;
  }
}

function say(message) {
  game.run.message = message;
  game.run.messageUntil = game.time + 2.2;
}

function stepFlying(dt) {
  const controls = input.readControls(width, height);
  const wind = game.run.mission.wind;
  const events = stepPlane(game.plane, controls, dt, wind, game.time);
  const missionEvents = stepMission(game.run, game.plane, dt, game.time);
  stepCrate(game.run, dt, wind, game.time);
  for (const event of [...events, ...missionEvents]) {
    audio.play(event);
    if (event === 'landing') say('Greased it. Lovely arrival.');
    if (event === 'rough-landing') say('Rough arrival — hull took a knock.');
    if (event === 'hard-landing') say('Hard landing! Check the hull gauge.');
    if (event === 'liftoff') say('Airborne. Gear up with G when ready.');
    if (event === 'crash' || event === 'failed') game.state = 'crashed';
    if (event === 'finished') game.state = 'complete';
  }
  // The crew only services her once she has been out and come back.
  if (game.run.stepIndex > 0 && serviceAtHome(game.plane, dt) && !game.serviced) {
    game.serviced = true;
    say('Crew is refuelling and patching her up.');
  }
  if (!game.plane.onGround) game.serviced = false;
  audio.update(game.plane, true);
}

function cameraFor() {
  const plane = game.plane;
  if (game.camera === 'cockpit' && game.state !== 'title') {
    return makeCamera({
      x: plane.x + Math.sin(plane.heading) * 2,
      y: plane.y + 2.6,
      z: plane.z - Math.cos(plane.heading) * 2,
      heading: plane.heading,
      pitch: plane.pitch - 0.015,
      roll: plane.roll * 0.94,
    }, width, height);
  }
  // Chase: behind and above, easing toward her heading and bank.
  const back = 47, up = 13.5;
  return makeCamera({
    x: plane.x - Math.sin(game.camHeading) * back,
    y: plane.y + up,
    z: plane.z + Math.cos(game.camHeading) * back,
    heading: game.camHeading,
    pitch: game.camPitch,
    roll: game.camRoll,
  }, width, height);
}

function easeCamera(dt) {
  const plane = game.plane;
  const turn = wrapAngle(plane.heading - game.camHeading);
  game.camHeading = wrapAngle(game.camHeading + turn * (1 - Math.exp(-dt * 3.2)));
  game.camPitch = lerp(game.camPitch, plane.pitch * 0.52 - 0.05, 1 - Math.exp(-dt * 3.5));
  game.camRoll = lerp(game.camRoll, plane.roll * 0.40, 1 - Math.exp(-dt * 3.5));
}

function render() {
  game.buttons = [];
  const cam = cameraFor();
  drawSky(ctx, cam, game.time);
  drawTerrain(ctx, cam);
  drawStrips(ctx, cam, game.time);
  const step = currentStep(game.run);
  if (game.state !== 'title' && step) {
    if (step.kind === 'drop') {
      drawDropTarget(ctx, cam, step.x, step.z);
      drawSmoke(ctx, cam, step.x + 44, step.z + 30, game.time);
    }
    if (step.kind === 'pickup') drawSmoke(ctx, cam, step.x, step.z, game.time);
  }
  drawObjects(ctx, cam, game.time);
  if (game.state !== 'title') {
    game.run.mission.steps.forEach((s, i) => {
      // Only the active ring and the next one: the rest would clutter the sky.
      if (s.kind === 'ring' && i >= game.run.stepIndex && i <= game.run.stepIndex + 1) {
        drawRing(ctx, cam, s, game.time, i === game.run.stepIndex);
      }
    });
    if (game.run.crate) drawCrate(ctx, cam, game.run.crate);
  }
  drawPlaneShadow(ctx, cam, game.plane);

  if (game.state === 'title') {
    drawChasePlane(ctx, width, height, game.plane, game.time, width * 0.20, -height * 0.17);
    drawTitle(ctx, width, height, game);
    return;
  }
  if (game.camera === 'cockpit') {
    drawCockpit(ctx, width, height, game.plane, game.time);
  } else {
    const offsetX = game.state === 'complete' ? -width * 0.16 : 0;
    drawChasePlane(ctx, width, height, game.plane, game.time, offsetX, 0);
  }
  if (game.state === 'flying' || game.state === 'paused') drawHud(ctx, width, height, game);
  if (game.state === 'paused') drawPause(ctx, width, height, game);
  if (game.state === 'complete') drawDebrief(ctx, width, height, game);
  if (game.state === 'crashed') drawCrash(ctx, width, height, game);
}

// Deterministic screenshot scenes (?shot=cover|cockpit|title|complete).
function setupShot(name) {
  game.time = 14.6;
  if (name === 'title') {
    game.state = 'title';
    game.selectedMission = 2;
    game.plane = scenicPlane(38);
    // A composed valley vista: river below, Millbrook ahead-right, walls far.
    game.plane.x = 70;
    game.plane.z = 330;
    game.plane.y = terrainHeight(70, 330) + 345;
    game.plane.heading = 0.06;
    game.plane.roll = 0.30;
    game.camHeading = game.plane.heading;
    game.camPitch = -0.03;
    game.camRoll = 0.13;
    game.run = startMission(MISSIONS[2]);
    return;
  }
  startSortie(0);
  const plane = game.plane;
  if (name === 'cover') {
    // Low over the river, ring ahead, Millbrook on the right bank.
    const ring = MISSIONS[0].steps[2];
    plane.heading = 0.14;
    plane.x = ring.x - Math.sin(plane.heading) * 310;
    plane.z = ring.z + Math.cos(plane.heading) * 310;
    plane.y = ring.y - 10;
    plane.pitch = 0.045;
    plane.roll = 0.27;
    plane.speed = 57;
    plane.throttle = 0.78;
    plane.onGround = false;
    plane.gearDown = false;
    plane.fuel = 84;
    plane.verticalSpeed = 2.4;
    game.run.stepIndex = 2;
    game.run.score = 1225;
    game.run.elapsed = 128;
    game.run.log = [
      { label: MISSIONS[0].steps[0].label, points: 640 },
      { label: MISSIONS[0].steps[1].label, points: 585 },
    ];
  } else if (name === 'cockpit') {
    game.camera = 'cockpit';
    plane.x = HOME_FIELD.x + 5;
    plane.z = HOME_FIELD.z + 560;
    plane.y = HOME_FIELD.elevation + 82;
    plane.heading = 0.012;
    plane.pitch = -0.065;
    plane.roll = 0.035;
    plane.speed = 33.5;
    plane.throttle = 0.34;
    plane.onGround = false;
    plane.gearDown = true;
    plane.fuel = 63;
    plane.verticalSpeed = -2.1;
    game.run.stepIndex = MISSIONS[0].steps.length - 1;
    game.run.score = 4920;
    game.run.elapsed = 341;
  } else if (name === 'complete') {
    plane.x = HOME_FIELD.x + 3;
    plane.z = HOME_FIELD.z - 60;
    plane.y = HOME_FIELD.elevation + 2.2;
    plane.heading = 0.02;
    plane.speed = 0;
    plane.throttle = 0;
    plane.onGround = true;
    plane.gearDown = true;
    plane.fuel = 57;
    plane.hull = 96;
    plane.landedAt = HOME_FIELD.name;
    plane.touchdownSink = -1.0;
    game.run.stepIndex = MISSIONS[0].steps.length;
    game.run.finished = true;
    game.run.elapsed = 372;
    game.run.log = [
      { label: 'Ring 1 — over the river bend', points: 640 },
      { label: 'Ring 2 — Millbrook rooftops', points: 585 },
      { label: 'Ring 3 — low over the water', points: 660 },
      { label: 'Ring 4 — Kestrel Meadow climb', points: 540 },
      { label: 'Ring 5 — Stoneford turn', points: 605 },
      { label: 'Ring 6 — the high gate', points: 620 },
      { label: 'Ring 7 — east wall run', points: 575 },
      { label: 'Ring 8 — homeward bound', points: 645 },
      { label: 'Touchdown at 1.0 m/s sink', points: 800 },
    ];
    game.run.score = game.run.log.reduce((sum, e) => sum + e.points, 0);
    game.state = 'complete';
  }
  game.camHeading = plane.heading;
  game.camPitch = plane.pitch * 0.52 - 0.05;
  game.camRoll = plane.roll * 0.40;
}

if (game.shot) setupShot(game.shot);
else toTitle();

let lastTimestamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min((now - lastTimestamp) / 1000, 0.05);
  lastTimestamp = now;
  if (game.shot) {
    render();
    return;
  }
  while (input.actions.length) handleAction(input.actions.shift());
  game.time += dt;
  if (game.state === 'title') {
    game.plane = scenicPlane(game.time);
    easeCamera(dt);
    audio.update(game.plane, false);
  } else if (game.state === 'flying') {
    // Fixed substeps keep the flight model stable on slow frames.
    let remaining = dt;
    while (remaining > 0 && game.state === 'flying') {
      const h = Math.min(remaining, 1 / 120);
      stepFlying(h);
      remaining -= h;
    }
    easeCamera(dt);
  } else {
    audio.update(game.plane, false);
  }
  render();
}
requestAnimationFrame(frame);
