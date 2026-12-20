// The valley: analytic terrain, the river, towns, the home runway and the
// meadow strip. Everything is a pure function of (x, z) in metres, x east and
// z south, so flight, rendering and landing checks always agree on the ground.
import { clamp, lerp, smoothstep, hash2, valueNoise } from './util.js';

// The river meanders north-south through the valley floor.
export function riverCenterX(z) {
  return 260 * Math.sin(z * 0.00042) + 130 * Math.sin(z * 0.00113 + 1.7);
}

export const HOME_FIELD = {
  name: 'Dawnfield',
  x: -170, z: 760, heading: 0, length: 560, width: 48, elevation: 26,
};

export const MEADOW_STRIP = {
  name: 'Kestrel Meadow',
  x: -470, z: -820, heading: 0.35, length: 330, width: 34, elevation: 64,
};

export const TOWNS = [
  { name: 'Millbrook', x: 430, z: -330, radius: 190, houses: 26, seed: 11 },
  { name: 'Stoneford', x: -560, z: -1380, radius: 210, houses: 30, seed: 23 },
  { name: 'Lakeview', x: 720, z: 1180, radius: 180, houses: 22, seed: 37 },
  { name: 'Pine Hollow', x: -820, z: 260, radius: 150, houses: 16, seed: 41 },
];

export const LAKE = { x: 980, z: 1560, rx: 430, rz: 300, elevation: 18 };

// Raw height before airfields and towns flatten their ground.
function rawHeight(x, z) {
  const riverX = riverCenterX(z);
  const fromRiver = Math.abs(x - riverX);
  // Valley floor, gently rolling, rising slowly toward the north end.
  let h = 22 + 14 * valueNoise(x * 0.0016, z * 0.0016) + clamp(-z * 0.012, -8, 46);
  // Foothills, then real mountains on both walls of a wide valley.
  const wall = Math.max(0, fromRiver - 650);
  h += Math.pow(wall / 1150, 1.7) * 580;
  h += smoothstep(430, 1650, fromRiver) * 130 * valueNoise(x * 0.0009 + 9, z * 0.0009);
  // Side ridges and crags so the skyline is not two straight walls.
  h += 110 * Math.pow(valueNoise(x * 0.00045 + 4, z * 0.00045), 2) * smoothstep(620, 1500, fromRiver);
  h += 58 * valueNoise(x * 0.0042, z * 0.0042) * smoothstep(560, 1300, fromRiver);
  h += 26 * valueNoise(x * 0.011, z * 0.011) * smoothstep(700, 1500, fromRiver);
  // Carve the river channel.
  h = lerp(14, h, smoothstep(26, 120, fromRiver));
  return h;
}

// Flatten toward a target elevation inside a soft-edged disc.
function flatten(h, x, z, cx, cz, radius, elevation) {
  const d = Math.hypot(x - cx, z - cz);
  return lerp(elevation, h, smoothstep(radius * 0.62, radius, d));
}

export function terrainHeight(x, z) {
  let h = rawHeight(x, z);
  h = flatten(h, x, z, HOME_FIELD.x, HOME_FIELD.z, 430, HOME_FIELD.elevation);
  h = flatten(h, x, z, MEADOW_STRIP.x, MEADOW_STRIP.z, 300, MEADOW_STRIP.elevation);
  for (const town of TOWNS) {
    h = flatten(h, x, z, town.x, town.z, town.radius + 130, 30 + town.seed);
  }
  // The lake basin sits a little below its shore.
  const lakeD = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  h = lerp(LAKE.elevation, h, smoothstep(0.82, 1.25, lakeD));
  return h;
}

export function isWater(x, z) {
  if (Math.abs(x - riverCenterX(z)) < 34 && terrainHeight(x, z) < 24) return true;
  const lakeD = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  return lakeD < 0.92;
}

// Is (x, z) on a prepared strip where a gentle touchdown is a landing?
export function onStrip(strip, x, z, margin = 0) {
  const dx = x - strip.x, dz = z - strip.z;
  const sin = Math.sin(strip.heading), cos = Math.cos(strip.heading);
  const along = dx * sin - dz * cos; // + toward the north end when heading 0
  const across = dx * cos + dz * sin;
  return Math.abs(along) <= strip.length / 2 + margin && Math.abs(across) <= strip.width / 2 + margin;
}

export function stripEnds(strip) {
  const sin = Math.sin(strip.heading), cos = Math.cos(strip.heading);
  const half = strip.length / 2;
  return {
    north: { x: strip.x + sin * half, z: strip.z - cos * half },
    south: { x: strip.x - sin * half, z: strip.z + cos * half },
  };
}

// Deterministic house plots for a town: position, size, yaw and roof tint.
export function townHouses(town) {
  const houses = [];
  for (let i = 0; i < town.houses; i++) {
    const a = hash2(town.seed, i * 3 + 1) * Math.PI * 2;
    const r = 26 + hash2(town.seed, i * 3 + 2) * (town.radius - 40);
    const x = town.x + Math.cos(a) * r;
    const z = town.z + Math.sin(a) * r * 0.82;
    houses.push({
      x, z,
      w: 13 + hash2(i, town.seed) * 10,
      d: 11 + hash2(i + 50, town.seed) * 8,
      h: 7 + hash2(i + 90, town.seed) * 7,
      yaw: hash2(i + 7, town.seed) * Math.PI,
      tint: hash2(i + 13, town.seed),
    });
  }
  return houses;
}

// A church tower / water tower landmark at each town centre.
export function townLandmark(town) {
  return { x: town.x + 14, z: town.z - 10, w: 12, d: 12, h: 34, yaw: 0.2, tint: 0.85, tower: true };
}
