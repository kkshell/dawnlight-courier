// Rendering the valley: a real perspective projection onto canvas 2D. Terrain
// is a heightfield mesh coloured by height, slope and field patchwork; towns,
// trees, strips, rings, clouds and smoke are projected the same way and
// painter-sorted by depth. No images, no libraries — all drawn code.
import { clamp, lerp, mixColor, cssColor, fogged, hash2, valueNoise, smoothstep } from './util.js';
import {
  terrainHeight, isWater, riverCenterX, townHouses, townLandmark,
  HOME_FIELD, MEADOW_STRIP, TOWNS, LAKE,
} from './world.js';

// Camera basis from heading/pitch/roll, plus a project() closure.
export function makeCamera(view, width, height) {
  const { x, y, z, heading, pitch, roll } = view;
  const sinH = Math.sin(heading), cosH = Math.cos(heading);
  const fwd = [sinH * Math.cos(pitch), Math.sin(pitch), -cosH * Math.cos(pitch)];
  const right0 = [cosH, 0, sinH];
  const up0 = [
    right0[1] * fwd[2] - right0[2] * fwd[1],
    right0[2] * fwd[0] - right0[0] * fwd[2],
    right0[0] * fwd[1] - right0[1] * fwd[0],
  ];
  const cosR = Math.cos(roll), sinR = Math.sin(roll);
  const right = right0.map((v, i) => v * cosR - up0[i] * sinR);
  const up = right0.map((v, i) => v * sinR + up0[i] * cosR);
  const focal = height * 1.02;
  const toCam = (px, py, pz) => {
    const dx = px - x, dy = py - y, dz = pz - z;
    return [
      dx * right[0] + dy * right[1] + dz * right[2],
      dx * up[0] + dy * up[1] + dz * up[2],
      dx * fwd[0] + dy * fwd[1] + dz * fwd[2],
    ];
  };
  return {
    x, y, z, heading, pitch, roll, fwd, right, up, focal, width, height, toCam,
    project(px, py, pz) {
      const [cx, cy, cz] = toCam(px, py, pz);
      if (cz < 2.5) return null;
      return {
        x: width / 2 + (cx / cz) * focal,
        y: height / 2 - (cy / cz) * focal,
        depth: cz,
        scale: focal / cz,
      };
    },
    projectCam([cx, cy, cz]) {
      return {
        x: width / 2 + (cx / cz) * focal,
        y: height / 2 - (cy / cz) * focal,
        depth: cz,
        scale: focal / cz,
      };
    },
  };
}

// Clip a world polygon against the near plane, then project it. Ground quads
// and terrain cells that straddle the camera still draw their visible part.
export function clippedScreenPolygon(cam, worldPoints) {
  let poly = worldPoints.map(([px, py, pz]) => cam.toCam(px, py, pz));
  const near = 3;
  const clipped = [];
  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const curIn = cur[2] >= near;
    const prevIn = prev[2] >= near;
    if (curIn !== prevIn) {
      const t = (near - prev[2]) / (cur[2] - prev[2]);
      clipped.push([
        prev[0] + (cur[0] - prev[0]) * t,
        prev[1] + (cur[1] - prev[1]) * t,
        near,
      ]);
    }
    if (curIn) clipped.push(cur);
  }
  poly = clipped;
  if (poly.length < 3) return null;
  return poly.map((p) => cam.projectCam(p));
}

function fillPolygon(ctx, pts, style) {
  ctx.fillStyle = style;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.fill();
}

// Dawn sky: peach horizon, rose band, deep blue zenith, sun low in the east,
// layered ridge silhouettes and drifting billboard clouds.
export function drawSky(ctx, cam, time) {
  const { width, height } = cam;
  const horizonY = height / 2 + Math.tan(-cam.pitch) * cam.focal;
  const grad = ctx.createLinearGradient(0, 0, 0, Math.max(horizonY, height * 0.55));
  grad.addColorStop(0, '#2c4a7c');
  grad.addColorStop(0.42, '#7d86b8');
  grad.addColorStop(0.72, '#e8a37e');
  grad.addColorStop(1, '#ffd9a3');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  // Distant ground haze below the horizon, so clipped near terrain never
  // leaves sky showing under the aeroplane.
  const groundGrad = ctx.createLinearGradient(0, Math.max(0, horizonY - 30), 0, height);
  groundGrad.addColorStop(0, '#e9c9a2');
  groundGrad.addColorStop(0.25, '#b3b98d');
  groundGrad.addColorStop(1, '#7d9a68');
  ctx.fillStyle = groundGrad;
  ctx.fillRect(0, Math.max(0, horizonY - 2), width, height);

  // Sun disc + glow, projected from a fixed dawn direction (east, low).
  const sunDir = { x: 0.86, y: 0.16, z: -0.34 };
  const sun = cam.project(cam.x + sunDir.x * 6000, cam.y + sunDir.y * 6000, cam.z + sunDir.z * 6000);
  if (sun) {
    const glow = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, height * 0.55);
    glow.addColorStop(0, 'rgba(255,236,190,0.95)');
    glow.addColorStop(0.12, 'rgba(255,205,140,0.55)');
    glow.addColorStop(1, 'rgba(255,190,130,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#fff3d0';
    ctx.beginPath();
    ctx.arc(sun.x, sun.y, height * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }

  drawClouds(ctx, cam, time);
  drawFarRidges(ctx, cam, horizonY);
}

// Layered ridge silhouettes on the horizon, parallaxed by heading, so the
// valley always closes in mountains instead of a hard terrain edge.
function drawFarRidges(ctx, cam, horizonY) {
  const { width, height } = cam;
  const layers = [
    { amp: height * 0.16, base: horizonY + height * 0.015, color: 'rgba(122,110,140,0.55)', seed: 3.1, freq: 0.55 },
    { amp: height * 0.11, base: horizonY + height * 0.045, color: 'rgba(92,104,104,0.65)', seed: 8.7, freq: 0.8 },
    { amp: height * 0.065, base: horizonY + height * 0.085, color: 'rgba(74,98,78,0.75)', seed: 15.3, freq: 1.15 },
  ];
  for (const layer of layers) {
    ctx.fillStyle = layer.color;
    ctx.beginPath();
    ctx.moveTo(-4, height);
    for (let sx = -4; sx <= width + 16; sx += 16) {
      const n = valueNoise(sx * 0.004 * layer.freq + layer.seed + cam.heading * 6.5, layer.seed);
      const n2 = valueNoise(sx * 0.013 * layer.freq + layer.seed * 2, layer.seed + 4);
      const y = layer.base - (n * 0.75 + n2 * 0.45) * layer.amp;
      ctx.lineTo(sx, y);
    }
    ctx.lineTo(width + 4, height);
    ctx.closePath();
    ctx.fill();
  }
}

const CLOUDS = [];
for (let i = 0; i < 46; i++) {
  CLOUDS.push({
    x: (hash2(i, 71) - 0.5) * 5600,
    z: (hash2(i, 72) - 0.5) * 6200,
    y: 620 + hash2(i, 73) * 330,
    r: 130 + hash2(i, 74) * 230,
    puffs: 4 + Math.floor(hash2(i, 75) * 4),
    seed: i,
  });
}

function drawClouds(ctx, cam, time) {
  const sorted = CLOUDS
    .map((c) => ({ c, p: cam.project(c.x + time * 2.2 % 400, c.y, c.z) }))
    .filter((e) => e.p && e.p.depth < 5200)
    .sort((a, b) => b.p.depth - a.p.depth);
  for (const { c, p } of sorted) {
    const w = c.r * p.scale;
    if (w < 6) continue;
    const warm = clamp(1 - p.depth / 5200, 0.25, 1);
    for (let i = 0; i < c.puffs; i++) {
      const off = (hash2(c.seed, i) - 0.5) * w * 1.5;
      const lift = (hash2(c.seed, i + 30) - 0.5) * w * 0.22;
      const pr = w * (0.34 + hash2(c.seed, i + 60) * 0.3);
      const g = ctx.createRadialGradient(p.x + off, p.y + lift - pr * 0.3, pr * 0.1, p.x + off, p.y + lift, pr);
      g.addColorStop(0, `rgba(255,240,226,${0.38 * warm})`);
      g.addColorStop(0.7, `rgba(248,205,185,${0.22 * warm})`);
      g.addColorStop(1, 'rgba(248,205,185,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(p.x + off, p.y + lift, pr, pr * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// Colour one terrain cell from its height, slope and field pattern.
function terrainColor(x, z, h, slope) {
  if (isWater(x, z)) {
    const sparkle = valueNoise(x * 0.05, z * 0.05);
    return mixColor([58, 116, 150], [128, 186, 205], sparkle * 0.7);
  }
  let color;
  if (h < 70) {
    // Valley floor: patchwork fields in big blocks, meadows between.
    const block = hash2(Math.floor(x / 190), Math.floor(z / 190));
    const nearRiver = Math.abs(x - riverCenterX(z)) < 150;
    if (nearRiver) color = mixColor([96, 150, 84], [128, 172, 92], valueNoise(x * 0.01, z * 0.01));
    else if (block < 0.34) color = [196, 168, 92];        // ripe wheat
    else if (block < 0.58) color = [112, 158, 76];        // pasture
    else if (block < 0.78) color = [140, 120, 78];        // ploughed
    else color = [86, 138, 88];                           // meadow
    color = mixColor(color, [150, 176, 96], valueNoise(x * 0.008 + 3, z * 0.008) * 0.35);
  } else if (h < 260) {
    color = mixColor([78, 126, 72], [58, 100, 62], valueNoise(x * 0.006, z * 0.006));
  } else if (h < 520) {
    color = mixColor([66, 100, 68], [98, 96, 88], smoothstep(340, 520, h));
  } else {
    color = mixColor([104, 100, 96], [240, 242, 246], smoothstep(540, 720, h));
  }
  if (slope > 0.7 && h > 110) color = mixColor(color, [110, 100, 92], clamp((slope - 0.7) * 0.75, 0, 0.65));
  // Per-cell tonal variation breaks up the big mountain facets.
  if (h > 130) {
    const tone = 0.88 + valueNoise(x * 0.02 + 7, z * 0.02) * 0.26;
    color = [color[0] * tone, color[1] * tone, color[2] * tone];
  }
  // Dawn light: east-facing warmth, a simple height-based lift.
  const lift = clamp(h / 900, 0, 0.16);
  return [color[0] * (1 + lift) + 8, color[1] * (1 + lift * 0.6), color[2] * (1 - lift * 0.4)];
}

// The heightfield mesh around the camera, painter-sorted far to near.
export function drawTerrain(ctx, cam) {
  const cell = 58;
  const nx = 58, nz = 46;
  const originX = Math.round(cam.x / cell) * cell - (nx / 2) * cell;
  const originZ = Math.round(cam.z / cell) * cell - (nz / 2) * cell;
  const points = [];
  for (let j = 0; j <= nz; j++) {
    points.push([]);
    for (let i = 0; i <= nx; i++) {
      const x = originX + i * cell, z = originZ + j * cell;
      const h = terrainHeight(x, z);
      points[j].push({ x, z, h, p: cam.project(x, h, z) });
    }
  }
  const cells = [];
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) {
      const a = points[j][i], b = points[j][i + 1], c = points[j + 1][i + 1], d = points[j + 1][i];
      const cx = (a.x + c.x) / 2, cz = (a.z + c.z) / 2;
      const dist = Math.hypot(cx - cam.x, cz - cam.z);
      if (dist > 3400) continue;
      const screen = clippedScreenPolygon(cam, [
        [a.x, a.h, a.z], [b.x, b.h, b.z], [c.x, c.h, c.z], [d.x, d.h, d.z],
      ]);
      if (!screen) continue;
      const minX = Math.min(...screen.map((p) => p.x));
      const maxX = Math.max(...screen.map((p) => p.x));
      const maxY = Math.max(...screen.map((p) => p.y));
      if (maxX < -60 || minX > cam.width + 60 || maxY < -80) continue;
      const h = (a.h + b.h + c.h + d.h) / 4;
      const slope = Math.max(Math.abs(b.h - a.h), Math.abs(d.h - a.h)) / cell;
      cells.push({ screen, cx, cz, h, slope, dist });
    }
  }
  cells.sort((p, q) => q.dist - p.dist);
  for (const cellQuad of cells) {
    const style = cssColor(fogged(terrainColor(cellQuad.cx, cellQuad.cz, cellQuad.h, cellQuad.slope), cellQuad.dist));
    fillPolygon(ctx, cellQuad.screen, style);
    // Hairline overlap kills seams between cells.
    ctx.strokeStyle = style;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}

// A flat quad on the ground (runway, apron, drop cross), slightly raised.
function groundQuad(ctx, cam, corners, color, alpha = 1) {
  const world = corners.map(([x, z, lift = 0.4]) => [x, terrainHeight(x, z) + lift, z]);
  const pts = clippedScreenPolygon(cam, world);
  if (!pts) return null;
  fillPolygon(ctx, pts, cssColor(fogged(color, pts[0].depth), alpha));
  return pts;
}

function stripCorners(strip, lengthScale = 1, widthScale = 1) {
  const sin = Math.sin(strip.heading), cos = Math.cos(strip.heading);
  const hl = (strip.length / 2) * lengthScale, hw = (strip.width / 2) * widthScale;
  const corner = (along, across) => [
    strip.x + sin * along + cos * across,
    strip.z - cos * along + sin * across,
  ];
  return [corner(hl, -hw), corner(hl, hw), corner(-hl, hw), corner(-hl, -hw)];
}

export function drawStrips(ctx, cam, time) {
  // Home runway: asphalt, threshold bars, centreline dashes, edge lights.
  groundQuad(ctx, cam, stripCorners(HOME_FIELD, 1.04, 1.5), [92, 96, 92]);
  groundQuad(ctx, cam, stripCorners(HOME_FIELD), [62, 66, 74]);
  const sin = Math.sin(HOME_FIELD.heading), cos = Math.cos(HOME_FIELD.heading);
  const at = (along, across) => [
    HOME_FIELD.x + sin * along + cos * across,
    HOME_FIELD.z - cos * along + sin * across,
  ];
  for (let along = -HOME_FIELD.length / 2 + 26; along < HOME_FIELD.length / 2 - 10; along += 44) {
    groundQuad(ctx, cam, [at(along, -1.4), at(along, 1.4), at(along + 20, 1.4), at(along + 20, -1.4)], [240, 238, 228]);
  }
  for (const end of [-1, 1]) {
    for (let i = -3; i <= 3; i++) {
      const a0 = end * (HOME_FIELD.length / 2 - 16);
      groundQuad(ctx, cam, [
        at(a0, i * 6 - 1.6), at(a0, i * 6 + 1.6),
        at(a0 - end * 13, i * 6 + 1.6), at(a0 - end * 13, i * 6 - 1.6),
      ], [245, 244, 236]);
    }
  }
  // Runway edge lights, lit for dawn.
  for (let along = -HOME_FIELD.length / 2; along <= HOME_FIELD.length / 2; along += 56) {
    for (const side of [-1, 1]) {
      const [x, z] = at(along, side * (HOME_FIELD.width / 2 + 3));
      const p = cam.project(x, terrainHeight(x, z) + 1.6, z);
      if (!p || p.depth > 2200) continue;
      const r = clamp(1.5 * p.scale, 1.2, 6);
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.2);
      g.addColorStop(0, 'rgba(255,214,130,0.95)');
      g.addColorStop(1, 'rgba(255,214,130,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.2, 0, Math.PI * 2); ctx.fill();
    }
  }
  // Apron and hangars beside the runway.
  groundQuad(ctx, cam, [
    [HOME_FIELD.x + 60, HOME_FIELD.z + 90], [HOME_FIELD.x + 190, HOME_FIELD.z + 90],
    [HOME_FIELD.x + 190, HOME_FIELD.z + 230], [HOME_FIELD.x + 60, HOME_FIELD.z + 230],
  ], [104, 106, 104]);

  // Meadow strip: mown grass, white markers, windsock handled with objects.
  groundQuad(ctx, cam, stripCorners(MEADOW_STRIP, 1.05, 1.35), [128, 160, 84]);
  groundQuad(ctx, cam, stripCorners(MEADOW_STRIP), [146, 176, 92]);
}

// One projected box building with a pitched roof.
function drawBuilding(ctx, cam, b) {
  const baseY = terrainHeight(b.x, b.z);
  const sin = Math.sin(b.yaw), cos = Math.cos(b.yaw);
  const corner = (lx, lz, ly) => cam.project(
    b.x + lx * cos - lz * sin, baseY + ly, b.z + lx * sin + lz * cos,
  );
  const hw = b.w / 2, hd = b.d / 2;
  const ground = [corner(-hw, -hd, 0), corner(hw, -hd, 0), corner(hw, hd, 0), corner(-hw, hd, 0)];
  const eave = [corner(-hw, -hd, b.h), corner(hw, -hd, b.h), corner(hw, hd, b.h), corner(-hw, hd, b.h)];
  if (ground.some((p) => !p) || eave.some((p) => !p)) return;
  const dist = ground[0].depth;
  const wall = mixColor([226, 208, 186], [196, 158, 128], b.tint);
  const roof = mixColor([150, 74, 58], [96, 84, 96], b.tint);
  const face = (pts, color) => {
    ctx.fillStyle = cssColor(fogged(color, dist));
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
    ctx.fill();
  };
  // Walls, far faces first by centroid depth.
  const faces = [0, 1, 2, 3].map((i) => {
    const j = (i + 1) % 4;
    return { pts: [ground[i], ground[j], eave[j], eave[i]], depth: (ground[i].depth + ground[j].depth) / 2, i };
  }).sort((p, q) => q.depth - p.depth);
  for (const f of faces) face(f.pts, mixColor(wall, [120, 104, 92], (f.i % 2) * 0.22));
  // Pitched roof along the long axis, or a spire for the landmark tower.
  if (b.tower) {
    const apex = corner(0, 0, b.h + 13);
    if (apex) for (let i = 0; i < 4; i++) face([eave[i], eave[(i + 1) % 4], apex], [84, 92, 104]);
  } else {
    const ridgeA = corner(-hw * 0.92, 0, b.h + b.d * 0.34);
    const ridgeB = corner(hw * 0.92, 0, b.h + b.d * 0.34);
    if (ridgeA && ridgeB) {
      face([eave[0], eave[1], ridgeB, ridgeA], roof);
      face([eave[2], eave[3], ridgeA, ridgeB], mixColor(roof, [70, 54, 50], 0.25));
      face([eave[1], eave[2], ridgeB], mixColor(wall, [110, 96, 84], 0.3));
      face([eave[3], eave[0], ridgeA], mixColor(wall, [110, 96, 84], 0.3));
    }
  }
  // Lit windows at dawn, only when close enough to read.
  if (dist < 900 && b.h > 6) {
    ctx.fillStyle = 'rgba(255,205,120,0.9)';
    for (let i = 0; i < 3; i++) {
      const p = corner(-hw * 0.5 + i * hw * 0.5, -hd - 0.2, b.h * 0.55);
      if (p) ctx.fillRect(p.x - 1.4, p.y - 1.8, 2.8, 3.6);
    }
  }
}

function drawTree(ctx, cam, x, z, size) {
  const groundY = terrainHeight(x, z);
  const base = cam.project(x, groundY, z);
  const top = cam.project(x, groundY + size, z);
  if (!base || !top) return;
  const w = size * 0.34 * base.scale;
  if (w < 1.2) return;
  const dist = base.depth;
  ctx.fillStyle = cssColor(fogged([92, 66, 48], dist));
  ctx.fillRect(base.x - w * 0.07, base.y - size * 0.3 * base.scale, w * 0.14, size * 0.3 * base.scale);
  for (let layer = 0; layer < 3; layer++) {
    const t = layer / 3;
    const cy = lerp(base.y - size * 0.22 * base.scale, top.y, t);
    const lw = w * (1 - t * 0.55);
    ctx.fillStyle = cssColor(fogged(mixColor([44, 92, 54], [74, 128, 70], t), dist));
    ctx.beginPath();
    ctx.moveTo(base.x - lw, cy);
    ctx.lineTo(base.x + lw, cy);
    ctx.lineTo(base.x, cy - size * 0.42 * base.scale);
    ctx.closePath();
    ctx.fill();
  }
}

// Trees, towns, hangars and the windsock, sorted far to near together.
export function drawObjects(ctx, cam, time) {
  const drawables = [];
  // Trees on a jittered grid, kept off fields' centres, water and strips.
  const step = 95;
  const minX = Math.floor((cam.x - 1900) / step) * step;
  const maxX = cam.x + 1900;
  const minZ = Math.floor((cam.z - 1900) / step) * step;
  const maxZ = cam.z + 1900;
  for (let gx = minX; gx < maxX; gx += step) {
    for (let gz = minZ; gz < maxZ; gz += step) {
      const hsh = hash2(gx * 0.13, gz * 0.13);
      if (hsh > 0.52) continue;
      const x = gx + (hash2(gx, gz) - 0.5) * 60;
      const z = gz + (hash2(gz, gx) - 0.5) * 60;
      const dist = Math.hypot(x - cam.x, z - cam.z);
      if (dist > 2100 || dist < 26) continue;
      const h = terrainHeight(x, z);
      if (h < 26 || h > 430 || isWater(x, z)) continue;
      if (Math.abs(x - HOME_FIELD.x) < 320 && Math.abs(z - HOME_FIELD.z) < 430) continue;
      if (Math.abs(x - MEADOW_STRIP.x) < 240 && Math.abs(z - MEADOW_STRIP.z) < 300) continue;
      if (TOWNS.some((t) => Math.hypot(x - t.x, z - t.z) < t.radius * 0.9)) continue;
      drawables.push({ dist, draw: () => drawTree(ctx, cam, x, z, 13 + hsh * 16) });
    }
  }
  for (const town of TOWNS) {
    if (Math.hypot(town.x - cam.x, town.z - cam.z) > 2600) continue;
    for (const house of townHouses(town)) {
      const dist = Math.hypot(house.x - cam.x, house.z - cam.z);
      if (dist < 2400) drawables.push({ dist, draw: () => drawBuilding(ctx, cam, house) });
    }
    const landmark = townLandmark(town);
    const dist = Math.hypot(landmark.x - cam.x, landmark.z - cam.z);
    drawables.push({ dist, draw: () => drawBuilding(ctx, cam, landmark) });
  }
  // Dawnfield hangars.
  const hangars = [
    { x: HOME_FIELD.x + 120, z: HOME_FIELD.z + 140, w: 52, d: 38, h: 15, yaw: 0, tint: 0.2 },
    { x: HOME_FIELD.x + 120, z: HOME_FIELD.z + 205, w: 44, d: 34, h: 13, yaw: 0, tint: 0.65 },
  ];
  for (const hangar of hangars) {
    const dist = Math.hypot(hangar.x - cam.x, hangar.z - cam.z);
    if (dist < 2400) drawables.push({ dist, draw: () => drawBuilding(ctx, cam, hangar) });
  }
  drawables.sort((a, b) => b.dist - a.dist);
  for (const d of drawables) d.draw();
  drawWindsock(ctx, cam, time, HOME_FIELD.x + 44, HOME_FIELD.z + 60);
  drawWindsock(ctx, cam, time, MEADOW_STRIP.x + 34, MEADOW_STRIP.z - 60);
}

function drawWindsock(ctx, cam, time, x, z) {
  const groundY = terrainHeight(x, z);
  const base = cam.project(x, groundY, z);
  const top = cam.project(x, groundY + 11, z);
  if (!base || !top || base.depth > 1600) return;
  ctx.strokeStyle = 'rgba(240,240,235,0.9)';
  ctx.lineWidth = Math.max(1, 0.35 * base.scale);
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  const flap = Math.sin(time * 5 + x) * 0.14;
  const tip = cam.project(x + 7.5, groundY + 10.2 + flap * 4, z + 1.5);
  if (!tip) return;
  ctx.fillStyle = '#e86a2a';
  ctx.beginPath();
  ctx.moveTo(top.x, top.y - 1.1 * base.scale);
  ctx.lineTo(tip.x, tip.y);
  ctx.lineTo(top.x, top.y + 1.1 * base.scale);
  ctx.closePath();
  ctx.fill();
}

// A golden target ring: segmented torus look, pulsing, with a light pillar so
// it reads from across the valley. Facing is the direction of travel through.
export function drawRing(ctx, cam, ring, time, active) {
  const segments = 36;
  const pulse = 1 + Math.sin(time * 3.2) * 0.035;
  const r = ring.radius * pulse;
  // Ring plane faces the approach: use the camera heading for a readable hoop
  // unless a fixed facing is stored on the ring.
  const facing = ring.facing ?? cam.heading;
  const rightX = Math.cos(facing), rightZ = Math.sin(facing);
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const px = ring.x + rightX * Math.cos(a) * r;
    const pz = ring.z + rightZ * Math.cos(a) * r;
    const py = ring.y + Math.sin(a) * r;
    pts.push(cam.project(px, py, pz));
  }
  if (pts.some((p) => !p)) return;
  const depth = pts[0].depth;
  const tube = clamp(r * 0.09 * pts[0].scale, 2, 15);
  // Light pillar to the ground.
  const ground = cam.project(ring.x, terrainHeight(ring.x, ring.z), ring.z);
  const centre = cam.project(ring.x, ring.y, ring.z);
  if (ground && centre && active) {
    const grad = ctx.createLinearGradient(0, centre.y, 0, ground.y);
    grad.addColorStop(0, 'rgba(255,205,90,0.20)');
    grad.addColorStop(1, 'rgba(255,205,90,0)');
    ctx.fillStyle = grad;
    const w = clamp(9 * centre.scale, 3, 46);
    ctx.fillRect(centre.x - w / 2, centre.y, w, ground.y - centre.y);
  }
  const strokeRing = (width, style) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.stroke();
  };
  if (active) strokeRing(tube * 2.6, 'rgba(255,190,70,0.28)');
  strokeRing(tube, active ? '#ffc94d' : 'rgba(200,205,215,0.55)');
  strokeRing(tube * 0.45, active ? '#fff0c0' : 'rgba(235,238,242,0.6)');
  // Segment lights around the hoop.
  if (active && depth < 1500) {
    for (let i = 0; i < 12; i++) {
      const p = pts[i * 3];
      const on = Math.floor(time * 4 + i) % 12 < 6;
      ctx.fillStyle = on ? '#fff6d8' : '#e8a33a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, clamp(tube * 0.34, 1.4, 5), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// Orange rescue smoke: a rising, drifting column of puffs.
export function drawSmoke(ctx, cam, x, z, time) {
  const groundY = terrainHeight(x, z);
  for (let i = 0; i < 16; i++) {
    const t = ((time * 0.14 + i / 16) % 1);
    const px = x + Math.sin(i * 2.4 + time) * 3 + t * 34;
    const py = groundY + 3 + t * 74;
    const pz = z + Math.cos(i * 1.9) * 3 + t * 9;
    const p = cam.project(px, py, pz);
    if (!p || p.depth > 2600) continue;
    const r = (5 + t * 17) * p.scale;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, Math.max(r, 1));
    g.addColorStop(0, `rgba(242,116,40,${0.62 * (1 - t)})`);
    g.addColorStop(1, 'rgba(242,116,40,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(r, 1), 0, Math.PI * 2);
    ctx.fill();
  }
}

// Red-cross drop target painted on the ground with a smoke marker.
export function drawDropTarget(ctx, cam, x, z) {
  const arm = 30, bar = 9;
  groundQuad(ctx, cam, [[x - arm, z - bar], [x + arm, z - bar], [x + arm, z + bar], [x - arm, z + bar]], [214, 52, 44], 0.92);
  groundQuad(ctx, cam, [[x - bar, z - arm], [x + bar, z - arm], [x + bar, z + arm], [x - bar, z + arm]], [214, 52, 44], 0.92);
  groundQuad(ctx, cam, [[x - arm - 12, z - arm - 12], [x + arm + 12, z - arm - 12], [x + arm + 12, z - arm - 4], [x - arm - 12, z - arm - 4]], [245, 242, 235], 0.85);
}

// The medicine crate under its parachute (or landed in the field).
export function drawCrate(ctx, cam, crate) {
  const p = cam.project(crate.x, crate.y, crate.z);
  if (!p) return;
  const s = clamp(2.6 * p.scale, 2, 40);
  if (!crate.landed) {
    const sway = Math.sin(crate.sway) * s * 0.5;
    ctx.fillStyle = '#e8543a';
    ctx.beginPath();
    ctx.ellipse(p.x + sway, p.y - s * 2.5, s * 2.1, s * 0.85, 0, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = '#f6e8d8';
    ctx.beginPath();
    ctx.ellipse(p.x + sway, p.y - s * 2.5, s * 0.8, s * 0.85, 0, Math.PI, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(60,50,44,0.8)';
    ctx.lineWidth = Math.max(1, s * 0.08);
    ctx.beginPath();
    ctx.moveTo(p.x + sway - s * 2, p.y - s * 2.5); ctx.lineTo(p.x, p.y);
    ctx.moveTo(p.x + sway + s * 2, p.y - s * 2.5); ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }
  ctx.fillStyle = '#8a6844';
  ctx.fillRect(p.x - s * 0.7, p.y - s * 0.5, s * 1.4, s * 1.1);
  ctx.fillStyle = '#d8342c';
  ctx.fillRect(p.x - s * 0.16, p.y - s * 0.42, s * 0.32, s * 0.94);
  ctx.fillRect(p.x - s * 0.5, p.y - s * 0.12, s, s * 0.32);
}

// Soft shadow blob under the aircraft, tightening as she descends.
export function drawPlaneShadow(ctx, cam, plane) {
  const groundY = terrainHeight(plane.x, plane.z);
  const height = plane.y - groundY;
  if (height > 260) return;
  const p = cam.project(plane.x + height * 0.35, groundY + 0.5, plane.z + height * 0.12);
  if (!p) return;
  const w = clamp(15 * p.scale * (1 + height / 300), 4, 220);
  ctx.fillStyle = `rgba(30,34,40,${clamp(0.34 - height / 900, 0.05, 0.34)})`;
  ctx.beginPath();
  ctx.ellipse(p.x, p.y, w, w * 0.3, -plane.roll * 0.4, 0, Math.PI * 2);
  ctx.fill();
}
