// Four dawn sorties from Dawnfield, each asking something different of the
// pilot: a ring course, a parachute medicine drop, a meadow rescue pickup,
// and a timed mail run on a tight tank. Every sortie ends by landing home.
import { riverCenterX, HOME_FIELD, MEADOW_STRIP, TOWNS } from './world.js';
import { terrainHeight } from './world.js';

function ring(x, z, aboveGround, radius = 30) {
  return { kind: 'ring', x, z, y: terrainHeight(x, z) + aboveGround, radius };
}

const millbrook = TOWNS[0];
const stoneford = TOWNS[1];
const lakeview = TOWNS[2];

export const MISSIONS = [
  {
    id: 'rings',
    name: 'Dawn Circuit',
    tag: 'RING COURSE',
    brief: 'Thread eight golden rings up the valley and home. '
      + 'Bank gently, mind the stall, and grease the landing.',
    fuel: 100, timeLimit: 0, wind: { x: 1.6, z: 0.4 },
    steps: [
      { ...ring(riverCenterX(120), 120, 210), label: 'Ring 1 — over the river bend' },
      { ...ring(330, -260, 240), label: 'Ring 2 — Millbrook rooftops' },
      { ...ring(riverCenterX(-620), -620, 200), label: 'Ring 3 — low over the water' },
      { ...ring(-470, -900, 260), label: 'Ring 4 — Kestrel Meadow climb' },
      { ...ring(stoneford.x + 120, stoneford.z + 160, 250), label: 'Ring 5 — Stoneford turn' },
      { ...ring(riverCenterX(-1500), -1500, 330, 34), label: 'Ring 6 — the high gate' },
      { ...ring(240, -980, 280), label: 'Ring 7 — east wall run' },
      { ...ring(riverCenterX(-80), -80, 190), label: 'Ring 8 — homeward bound' },
      { kind: 'land-home', label: 'Land at Dawnfield and roll to a stop' },
    ],
  },
  {
    id: 'drop',
    name: 'Medicine for Stoneford',
    tag: 'CARGO DROP',
    brief: 'Stoneford clinic needs the crate in your hold. Line up over the '
      + 'red cross, press SPACE to drop, then fly home. Low and slow scores.',
    fuel: 92, timeLimit: 0, wind: { x: 3.4, z: -0.8 },
    steps: [
      { ...ring(riverCenterX(-500), -500, 230), label: 'North up the valley' },
      {
        kind: 'drop', x: stoneford.x, z: stoneford.z - 40,
        y: terrainHeight(stoneford.x, stoneford.z) + 6, radius: 95,
        label: 'Drop the medicine crate on the red cross (SPACE)',
      },
      { ...ring(riverCenterX(-700), -700, 240), label: 'Turn for home' },
      { kind: 'land-home', label: 'Land at Dawnfield and roll to a stop' },
    ],
  },
  {
    id: 'rescue',
    name: 'Kestrel Meadow Rescue',
    tag: 'RESCUE PICKUP',
    brief: 'A shepherd is hurt by the orange smoke at Kestrel Meadow. Land on '
      + 'the grass strip, stop beside the smoke, then bring him home gently.',
    fuel: 96, timeLimit: 0, wind: { x: -2.2, z: 1.2 },
    steps: [
      { ...ring(riverCenterX(-420), -420, 220), label: 'Follow the river north' },
      {
        kind: 'pickup', x: MEADOW_STRIP.x + 26, z: MEADOW_STRIP.z - 40,
        y: MEADOW_STRIP.elevation, radius: 120,
        label: 'Land at Kestrel Meadow and stop by the orange smoke',
      },
      { ...ring(riverCenterX(-260), -260, 230), label: 'Climb away, passenger aboard' },
      { kind: 'land-home', label: 'Land at Dawnfield — gently, he is hurt' },
    ],
  },
  {
    id: 'mail',
    name: 'The Lakeview Mail',
    tag: 'TIMED DELIVERY',
    brief: 'The mail boat leaves Lakeview in four minutes and your tank is '
      + 'half full. Fast gates, no sightseeing, land with fumes to spare.',
    fuel: 54, timeLimit: 240, wind: { x: 2.6, z: 2.0 },
    steps: [
      { ...ring(300, 1180, 200), label: 'Gate 1 — south-east turn' },
      { ...ring(lakeview.x - 60, lakeview.z - 120, 190), label: 'Gate 2 — Lakeview shore' },
      { ...ring(430, 420, 230), label: 'Gate 3 — east fields' },
      { ...ring(riverCenterX(-160), -160, 210), label: 'Gate 4 — river gate' },
      { kind: 'land-home', label: 'Land at Dawnfield before the boat sails' },
    ],
  },
];

// Fresh run state for one sortie.
export function startMission(mission) {
  return {
    mission,
    stepIndex: 0,
    elapsed: 0,
    score: 0,
    log: [],            // { label, points } lines for the debrief
    crate: null,        // falling medicine crate { x, y, z, vx, vz, landed }
    pickupTimer: 0,
    finished: false,
    failed: '',
    message: '',
    messageUntil: 0,
  };
}

export function currentStep(run) {
  return run.mission.steps[run.stepIndex] || null;
}

// Where the HUD arrow points for the current step.
export function stepTarget(step) {
  if (!step) return null;
  if (step.kind === 'land-home') {
    return { x: HOME_FIELD.x, y: HOME_FIELD.elevation + 30, z: HOME_FIELD.z };
  }
  return { x: step.x, y: step.y, z: step.z };
}

function completeStep(run, points, note) {
  const step = currentStep(run);
  run.score += points;
  run.log.push({ label: note || step.label, points });
  run.stepIndex += 1;
  run.pickupTimer = 0;
  if (run.stepIndex >= run.mission.steps.length) run.finished = true;
  return true;
}

// Advance the sortie. Returns event strings ('ring', 'drop-away', ...).
export function stepMission(run, plane, dt, time) {
  const events = [];
  if (run.finished || run.failed) return events;
  run.elapsed += dt;
  const limit = run.mission.timeLimit;
  if (limit && run.elapsed > limit) {
    run.failed = 'The mail boat sailed without your letters.';
    events.push('failed');
    return events;
  }
  const step = currentStep(run);
  if (!step) return events;

  if (step.kind === 'ring') {
    const d = Math.hypot(plane.x - step.x, plane.y - step.y, plane.z - step.z);
    if (d < step.radius + 14 && !plane.onGround) {
      const centred = Math.max(0, 1 - d / (step.radius + 14));
      completeStep(run, Math.round(300 + centred * 400), step.label);
      run.message = `Through! +${run.log[run.log.length - 1].points}`;
      run.messageUntil = time + 2.4;
      events.push('ring');
    }
  } else if (step.kind === 'drop') {
    if (run.crate && run.crate.landed) {
      const d = Math.hypot(run.crate.x - step.x, run.crate.z - step.z);
      const points = d < 30 ? 1200 : d < 70 ? 850 : d < step.radius ? 500 : 150;
      completeStep(run, points, `Medicine down ${Math.round(d)} m from the cross`);
      run.message = d < step.radius ? 'The clinic waves — crate delivered!' : 'Crate down in the fields. They will fetch it.';
      run.messageUntil = time + 3.2;
      events.push('delivered');
    }
  } else if (step.kind === 'pickup') {
    const d = Math.hypot(plane.x - step.x, plane.z - step.z);
    if (plane.onGround && plane.speed < 1.5 && d < step.radius) {
      run.pickupTimer += dt;
      run.message = `Loading the shepherd… ${Math.max(0, 3 - run.pickupTimer).toFixed(0)}`;
      run.messageUntil = time + 0.4;
      if (run.pickupTimer >= 3) {
        completeStep(run, 900, 'Shepherd aboard at Kestrel Meadow');
        run.message = 'Passenger aboard. Fly him home gently.';
        run.messageUntil = time + 3.2;
        events.push('pickup');
      }
    } else {
      run.pickupTimer = 0;
    }
  } else if (step.kind === 'land-home') {
    if (plane.onGround && plane.speed < 1.5 && plane.landedAt === HOME_FIELD.name) {
      const sink = Math.abs(plane.touchdownSink);
      const landingPoints = sink < 1.2 ? 800 : sink < 2.6 ? 550 : sink < 4.5 ? 300 : 120;
      completeStep(run, landingPoints, `Touchdown at ${sink.toFixed(1)} m/s sink`);
      events.push('finished');
    }
  }
  return events;
}

// Release the medicine crate; it falls under a small parachute, drifting.
export function dropCrate(run, plane) {
  const step = currentStep(run);
  if (!step || step.kind !== 'drop' || run.crate || plane.onGround) return false;
  run.crate = {
    x: plane.x, y: plane.y - 3, z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.55,
    vz: -Math.cos(plane.heading) * plane.speed * 0.55,
    vy: 0, landed: false, sway: 0,
  };
  run.message = 'Crate away!';
  return true;
}

export function stepCrate(run, dt, wind, time) {
  const crate = run.crate;
  if (!crate || crate.landed) return;
  crate.sway += dt * 2.2;
  crate.vy = Math.max(crate.vy - dt * 9, -6.5);        // parachute descent
  crate.vx += (wind.x - crate.vx) * dt * 0.8;
  crate.vz += (wind.z - crate.vz) * dt * 0.8;
  crate.x += crate.vx * dt;
  crate.z += crate.vz * dt;
  crate.y += crate.vy * dt;
  const ground = terrainHeight(crate.x, crate.z);
  if (crate.y <= ground + 1) {
    crate.y = ground + 1;
    crate.landed = true;
  }
}

// Debrief grade from score, hull, fuel and (for the mail run) time left.
export function gradeRun(run, plane) {
  let total = run.score + Math.round(plane.hull * 4) + Math.round(plane.fuel * 3);
  if (run.mission.timeLimit) total += Math.max(0, Math.round((run.mission.timeLimit - run.elapsed) * 4));
  const grade = total >= 5200 ? 'S' : total >= 4200 ? 'A' : total >= 3200 ? 'B' : total >= 2200 ? 'C' : 'D';
  return { total, grade };
}
