// The aeroplane: an arcade flight model with real discipline in it. Throttle,
// pitch and bank trade against speed; fly too slowly nose-high and she stalls;
// gusts push her sideways; the ground is unforgiving about sink rate and bank.
import { clamp, lerp, wrapAngle } from './util.js';
import { terrainHeight, isWater, onStrip, HOME_FIELD, MEADOW_STRIP } from './world.js';

export const STALL_SPEED = 23;      // m/s, about 45 knots
export const ROTATE_SPEED = 27;     // m/s to lift off comfortably
export const MAX_SPEED = 86;

export function newPlane() {
  return {
    x: HOME_FIELD.x, y: HOME_FIELD.elevation + 2.2, z: HOME_FIELD.z + 210,
    heading: 0, pitch: 0, roll: 0,
    speed: 0, verticalSpeed: 0,
    throttle: 0, fuel: 100, hull: 100,
    onGround: true, gearDown: true, engineOn: true,
    stalled: false, crashed: false, crashReason: '',
    touchdownSink: 0, landedAt: '',
    propAngle: 0, gust: 0, slip: 0,
  };
}

// controls: { pitch, roll, rudder } each -1..1, throttleDelta per second,
// brake boolean. wind: { x, z } m/s. Returns event strings for sound/HUD.
export function stepPlane(plane, controls, dt, wind, time) {
  const events = [];
  if (plane.crashed) return events;

  // --- throttle and engine ---
  plane.throttle = clamp(plane.throttle + controls.throttleDelta * dt, 0, 1);
  if (plane.fuel <= 0) { plane.engineOn = false; plane.throttle = 0; }
  if (plane.engineOn) plane.fuel = Math.max(0, plane.fuel - dt * (0.045 + plane.throttle * 0.165));
  const thrust = plane.engineOn ? plane.throttle * 15.5 : 0;
  plane.propAngle += dt * (plane.engineOn ? 9 + plane.throttle * 46 : Math.max(0, 9 - plane.speed));

  // --- attitude ---
  const authority = clamp(plane.speed / 34, 0.25, 1);
  if (!plane.onGround) {
    plane.pitch = clamp(plane.pitch + controls.pitch * 0.85 * authority * dt, -0.58, 0.52);
    plane.pitch = lerp(plane.pitch, clamp(plane.pitch, -0.4, 0.34), dt * 0.12);
    const targetRoll = controls.roll * 1.02;
    plane.roll = lerp(plane.roll, targetRoll, 1 - Math.exp(-dt * 3.4));
    // Coordinated turn: bank turns her, rudder trims the nose.
    const turnRate = Math.tan(plane.roll) * 9.81 / Math.max(plane.speed, 18) * 0.82;
    plane.heading = wrapAngle(plane.heading + (turnRate + controls.rudder * 0.16 * authority) * dt);
    plane.slip = lerp(plane.slip, controls.rudder - Math.sin(plane.roll) * 0.4, dt * 2);
  } else {
    plane.roll = lerp(plane.roll, 0, dt * 6);
    plane.pitch = lerp(plane.pitch, plane.speed > ROTATE_SPEED ? controls.pitch * 0.22 : 0, dt * 4);
    plane.heading = wrapAngle(plane.heading + controls.rudder * clamp(plane.speed / 22, 0, 1) * 0.34 * dt);
    plane.slip = 0;
  }

  // --- speed: thrust against drag and gravity along the flight path ---
  const drag = 0.0028 * plane.speed * plane.speed + (plane.gearDown ? 0.35 : 0);
  let accel = thrust - drag - 9.81 * Math.sin(plane.pitch) * 0.62;
  if (plane.onGround) {
    accel -= 0.55;                                   // rolling resistance
    if (controls.brake) accel -= 7.5;
    if (!onStrip(HOME_FIELD, plane.x, plane.z, 6) && !onStrip(MEADOW_STRIP, plane.x, plane.z, 6)) {
      accel -= 2.4;                                  // rough grass drags
    }
  }
  plane.speed = clamp(plane.speed + accel * dt, 0, MAX_SPEED);

  // --- stall: slow and nose-high, the wing lets go ---
  const wasStalled = plane.stalled;
  plane.stalled = !plane.onGround && plane.speed < STALL_SPEED && plane.pitch > 0.02;
  if (plane.stalled) {
    plane.pitch = Math.max(-0.34, plane.pitch - dt * 0.55);   // nose drops
    if (!wasStalled) events.push('stall');
  }

  // --- vertical motion ---
  const groundY = terrainHeight(plane.x, plane.z);
  const heightAboveGround = plane.y - groundY;
  if (plane.onGround) {
    plane.verticalSpeed = 0;
    plane.y = groundY + 2.2;
    if (plane.speed > ROTATE_SPEED && controls.pitch > 0.25) {
      plane.onGround = false;
      plane.pitch = 0.16;
      plane.y += 1.2;
      events.push('liftoff');
    }
  } else {
    let vs = plane.speed * Math.sin(plane.pitch);
    if (plane.speed < STALL_SPEED) vs -= (STALL_SPEED - plane.speed) * 0.55;
    if (heightAboveGround < 9 && vs < 0) vs *= 0.55 + heightAboveGround / 20; // ground effect cushion
    plane.verticalSpeed = vs;
    plane.y += vs * dt;
  }

  // --- horizontal motion, with the valley wind and its gusts ---
  const gustiness = 0.6 + 0.4 * Math.sin(time * 0.7) * Math.sin(time * 0.23 + 2);
  plane.gust = gustiness;
  const airX = Math.sin(plane.heading) * plane.speed * Math.cos(plane.pitch);
  const airZ = -Math.cos(plane.heading) * plane.speed * Math.cos(plane.pitch);
  const drift = plane.onGround ? 0 : 1;
  plane.x += (airX + wind.x * gustiness * drift) * dt;
  plane.z += (airZ + wind.z * gustiness * drift) * dt;
  // Soft valley walls: nudge her back inside the play area.
  plane.x = clamp(plane.x, -2400, 2400);
  plane.z = clamp(plane.z, -2900, 2900);
  plane.y = Math.min(plane.y, 1250);

  // --- meeting the ground ---
  if (!plane.onGround && plane.y <= groundY + 2.2) {
    plane.touchdownSink = plane.verticalSpeed;
    const onHome = onStrip(HOME_FIELD, plane.x, plane.z, 4);
    const onMeadow = onStrip(MEADOW_STRIP, plane.x, plane.z, 4);
    const prepared = onHome || onMeadow;
    const banked = Math.abs(plane.roll) > 0.42;
    if (isWater(plane.x, plane.z)) {
      crash(plane, 'You ditched in the river. The current took the mail.');
      events.push('crash');
    } else if (plane.verticalSpeed < -8.5 || (banked && plane.verticalSpeed < -3.5)) {
      crash(plane, banked ? 'A wingtip caught the ground.' : 'You arrived far too fast, nose down.');
      events.push('crash');
    } else if (!prepared && plane.speed > 46) {
      crash(plane, 'Rough ground at speed tore the gear away.');
      events.push('crash');
    } else {
      plane.onGround = true;
      plane.y = groundY + 2.2;
      plane.landedAt = onHome ? HOME_FIELD.name : onMeadow ? MEADOW_STRIP.name : 'rough ground';
      // Damage tells the story of the arrival.
      let damage = 0;
      if (plane.verticalSpeed < -4.5) damage += (-plane.verticalSpeed - 4.5) * 7;
      if (!prepared) damage += 9;
      if (!plane.gearDown) damage += 26;
      if (banked) damage += 12;
      if (damage > 0) {
        plane.hull = Math.max(0, plane.hull - damage);
        events.push(damage > 18 ? 'hard-landing' : 'rough-landing');
      } else {
        events.push('landing');
      }
      if (plane.hull <= 0) {
        crash(plane, 'The airframe gave up on touchdown.');
        events.push('crash');
      }
    }
  }
  return events;
}

function crash(plane, reason) {
  plane.crashed = true;
  plane.crashReason = reason;
  plane.speed = 0;
  plane.throttle = 0;
  plane.engineOn = false;
}

// Stopped at Dawnfield: the crew refuels and patches her up.
export function serviceAtHome(plane, dt) {
  if (plane.onGround && plane.speed < 1 && onStrip(HOME_FIELD, plane.x, plane.z, 30)) {
    const before = plane.fuel;
    plane.fuel = Math.min(100, plane.fuel + dt * 9);
    plane.hull = Math.min(100, plane.hull + dt * 6);
    if (!plane.engineOn && plane.fuel > 1) plane.engineOn = true;
    return plane.fuel > before;
  }
  return false;
}
