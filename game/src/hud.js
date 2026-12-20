// Heads-up display and screens: compass tape, speed and altitude tapes,
// objective banner with a target arrow, fuel/hull/throttle, a valley minimap,
// warnings, and the title / pause / debrief / crash screens. Buttons drawn
// here register their rectangles so mouse clicks land where they look.
import { clamp, formatClock, headingDegrees, wrapAngle } from './util.js';
import { HOME_FIELD, MEADOW_STRIP, TOWNS, riverCenterX } from './world.js';
import { currentStep, stepTarget, gradeRun, MISSIONS } from './missions.js';

const INK = '#f6efdd';
const PANEL = 'rgba(18,24,34,0.62)';
const GOLD = '#ffc94d';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.fillStyle = PANEL;
  ctx.strokeStyle = 'rgba(255,220,160,0.35)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = INK, align = 'left', weight = 600) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align;
  ctx.fillText(str, x, y);
}

export function drawHud(ctx, width, height, game) {
  const { plane, run, time } = game;
  drawCompassTape(ctx, width, plane);
  if (game.camera !== 'cockpit') {
    drawSpeedTape(ctx, height, plane);
    drawAltitudeTape(ctx, width, height, plane);
  }
  drawObjective(ctx, width, game);
  if (game.camera !== 'cockpit') {
    drawStatusBars(ctx, height, game);
    drawMinimap(ctx, width, height, game);
  }
  drawWarnings(ctx, width, height, game);
  if (run.message && time < run.messageUntil) {
    ctx.save();
    ctx.font = '700 26px Georgia, serif';
    const w = ctx.measureText(run.message).width + 44;
    panel(ctx, width / 2 - w / 2, height * 0.155, w, 44, 22);
    text(ctx, run.message, width / 2, height * 0.155 + 30, 24, '#ffe9b8', 'center', 700);
    ctx.restore();
  }
  // Score and clock, top-right under the altitude tape.
  const clock = run.mission.timeLimit
    ? `⏱ ${formatClock(run.mission.timeLimit - run.elapsed)} left`
    : `⏱ ${formatClock(run.elapsed)}`;
  panel(ctx, width - 196, 72, 156, 62, 11);
  text(ctx, `SCORE ${run.score}`, width - 118, 100, 17, GOLD, 'center', 800);
  text(ctx, clock, width - 118, 124, 15, INK, 'center');
}

function drawCompassTape(ctx, width, plane) {
  const w = Math.min(470, width * 0.40), x = width / 2 - w / 2, y = 14, h = 46;
  panel(ctx, x, y, w, h, 10);
  const heading = headingDegrees(plane.heading);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 2, w - 8, h - 4, 8);
  ctx.clip();
  const pxPerDeg = w / 110;
  // Walk absolute compass degrees so labels land on round numbers.
  const firstDeg = Math.floor((heading - 70) / 5) * 5;
  for (let deg = firstDeg; deg <= heading + 70; deg += 5) {
    const wrapped = ((deg % 360) + 360) % 360;
    const sx = width / 2 + (deg - heading) * pxPerDeg;
    if (wrapped % 30 === 0) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[wrapped] || String(wrapped / 10);
      text(ctx, label, sx, y + 24, wrapped % 90 === 0 ? 19 : 14,
        wrapped === 0 ? '#ff9a7a' : INK, 'center', 800);
      ctx.fillStyle = INK;
      ctx.fillRect(sx - 1, y + 30, 2, 9);
    } else if (wrapped % 10 === 0) {
      ctx.fillStyle = 'rgba(246,239,221,0.7)';
      ctx.fillRect(sx - 0.75, y + 33, 1.5, 7);
    }
  }
  ctx.restore();
  // Centre caret and digital heading.
  ctx.fillStyle = GOLD;
  ctx.beginPath();
  ctx.moveTo(width / 2, y + h - 2);
  ctx.lineTo(width / 2 - 8, y + h - 13);
  ctx.lineTo(width / 2 + 8, y + h - 13);
  ctx.closePath();
  ctx.fill();
  text(ctx, `${String(heading).padStart(3, '0')}°`, width / 2, y + h + 22, 17, GOLD, 'center', 800);
}

function tape(ctx, x, y, w, h, value, step, label, unit, accent) {
  panel(ctx, x, y, w, h, 10);
  text(ctx, label, x + w / 2, y + 20, 11, '#c8d4e2', 'center', 700);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 26, w - 6, h - 58, 6);
  ctx.clip();
  const pxPerUnit = (h - 80) / (step * 6);
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const sy = y + h / 2 - (v - value) * pxPerUnit;
    ctx.fillStyle = 'rgba(246,239,221,0.75)';
    ctx.fillRect(x + 8, sy - 1, 12, 2);
    text(ctx, String(v), x + w - 10, sy + 5, 13, INK, 'right', 600);
  }
  ctx.restore();
  // Current value box.
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.roundRect(x + 6, y + h / 2 - 17, w - 12, 34, 7);
  ctx.fill();
  text(ctx, String(Math.round(value)), x + w / 2, y + h / 2 + 8, 21, '#1c2430', 'center', 800);
  text(ctx, unit, x + w / 2, y + h - 9, 11, '#c8d4e2', 'center', 700);
}

function drawSpeedTape(ctx, height, plane) {
  const knots = plane.speed * 1.944;
  tape(ctx, 16, height * 0.30, 92, height * 0.34, knots, 10, 'SPEED', 'knots',
    knots < 48 && !plane.onGround ? '#ff7a5c' : GOLD);
}

function drawAltitudeTape(ctx, width, height, plane) {
  const feet = Math.max(0, plane.y * 3.281);
  tape(ctx, width - 108, height * 0.30, 92, height * 0.34, feet, 100, 'ALTITUDE', 'feet', GOLD);
  const vsFpm = Math.round(plane.verticalSpeed * 3.281 * 60 / 10) * 10;
  const arrow = vsFpm > 40 ? '▲' : vsFpm < -40 ? '▼' : '◆';
  text(ctx, `${arrow} ${vsFpm} ft/min`, width - 62, height * 0.30 + height * 0.34 + 24, 13,
    vsFpm < -700 ? '#ff9a7a' : INK, 'center', 700);
}

function drawObjective(ctx, width, game) {
  const { plane, run } = game;
  const step = currentStep(run);
  const w = Math.min(372, width * 0.32);
  panel(ctx, 16, 14, w, 74, 12);
  text(ctx, run.mission.name.toUpperCase(), 32, 40, 13, GOLD, 'left', 800);
  if (step) {
    text(ctx, step.label, 32, 64, 16.5, INK, 'left', 600);
    const target = stepTarget(step);
    const dist = Math.hypot(plane.x - target.x, plane.z - target.z);
    const bearing = Math.atan2(target.x - plane.x, -(target.z - plane.z));
    const rel = wrapAngle(bearing - plane.heading);
    // Target arrow, rotated to the relative bearing.
    const ax = 16 + w - 44, ay = 51;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(rel);
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.moveTo(0, -17); ctx.lineTo(10, 12); ctx.lineTo(0, 5); ctx.lineTo(-10, 12);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
    text(ctx, dist > 950 ? `${(dist / 1000).toFixed(1)} km` : `${Math.round(dist)} m`,
      ax, 82, 12.5, '#ffe9b8', 'center', 700);
    const done = run.stepIndex, total = run.mission.steps.length;
    text(ctx, `Objective ${Math.min(done + 1, total)} of ${total}`, 32, 82, 12, '#c8d4e2', 'left', 600);
  }
}

function statusBar(ctx, x, y, w, frac, color, label, value) {
  text(ctx, label, x, y + 4, 12, '#c8d4e2', 'left', 700);
  ctx.fillStyle = 'rgba(10,14,20,0.75)';
  ctx.beginPath(); ctx.roundRect(x + 62, y - 8, w, 14, 6); ctx.fill();
  ctx.fillStyle = color;
  if (frac > 0.01) {
    ctx.beginPath(); ctx.roundRect(x + 64, y - 6, (w - 4) * clamp(frac, 0, 1), 10, 5); ctx.fill();
  }
  text(ctx, value, x + 70 + w, y + 4, 12.5, INK, 'left', 700);
}

function drawStatusBars(ctx, height, game) {
  const { plane } = game;
  const y = height - 108;
  panel(ctx, 16, y - 24, 318, 104, 12);
  statusBar(ctx, 30, y, 150, plane.throttle, GOLD, 'THROTTLE', `${Math.round(plane.throttle * 100)}%`);
  statusBar(ctx, 30, y + 26, 150, plane.fuel / 100,
    plane.fuel < 18 ? '#ff5a4a' : '#7fd08a', 'FUEL', `${Math.round(plane.fuel)}%`);
  statusBar(ctx, 30, y + 52, 150, plane.hull / 100,
    plane.hull < 40 ? '#ff5a4a' : '#8fc3e8', 'HULL', `${Math.round(plane.hull)}%`);
}

function drawMinimap(ctx, width, height, game) {
  const { plane, run } = game;
  const size = 168, x = width - size - 16, y = height - size - 16;
  panel(ctx, x, y, size, size, 12);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 4, size - 8, size - 8, 9);
  ctx.clip();
  ctx.fillStyle = '#33513c';
  ctx.fillRect(x, y, size, size);
  // World window: x in [-1500, 1500], z in [-2100, 2100], north up.
  const mx = (wx) => x + ((wx + 1500) / 3000) * size;
  const mz = (wz) => y + ((wz + 2100) / 4200) * size;
  // Mountain shading on both walls.
  ctx.fillStyle = 'rgba(120,110,96,0.55)';
  ctx.fillRect(x, y, size * 0.16, size);
  ctx.fillRect(x + size * 0.84, y, size * 0.16, size);
  // River.
  ctx.strokeStyle = '#7fc4dd';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let z = -2100; z <= 2100; z += 90) {
    const px = mx(riverCenterX(z)), py = mz(z);
    if (z === -2100) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.stroke();
  // Towns, strips.
  ctx.fillStyle = '#f0d9a8';
  for (const town of TOWNS) {
    ctx.beginPath(); ctx.arc(mx(town.x), mz(town.z), 3.4, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(mx(HOME_FIELD.x) - 2, mz(HOME_FIELD.z) - 8, 4, 16);
  ctx.fillStyle = '#bfe39a';
  ctx.fillRect(mx(MEADOW_STRIP.x) - 2, mz(MEADOW_STRIP.z) - 6, 4, 12);
  // Remaining rings of this sortie.
  run.mission.steps.forEach((step, i) => {
    if (step.kind !== 'ring' && step.kind !== 'drop' && step.kind !== 'pickup') return;
    ctx.strokeStyle = i === run.stepIndex ? GOLD : i < run.stepIndex ? 'rgba(127,208,138,0.8)' : 'rgba(230,235,240,0.55)';
    ctx.lineWidth = i === run.stepIndex ? 2.6 : 1.6;
    ctx.beginPath(); ctx.arc(mx(step.x), mz(step.z), i === run.stepIndex ? 6 : 4.5, 0, Math.PI * 2); ctx.stroke();
  });
  // The plane, as a heading wedge.
  ctx.save();
  ctx.translate(mx(plane.x), mz(plane.z));
  ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#b83a34';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
  ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.restore();
  text(ctx, 'N', x + size - 16, y + 20, 13, INK, 'center', 800);
  ctx.restore();
}

function drawWarnings(ctx, width, height, game) {
  const { plane, time } = game;
  const warnings = [];
  if (plane.stalled) warnings.push(['STALL — nose down, add power!', '#ff5a4a']);
  else if (!plane.onGround && plane.speed < 26) warnings.push(['LOW SPEED', '#ffb35c']);
  if (plane.fuel <= 0) warnings.push(['ENGINE OUT — glide for a field!', '#ff5a4a']);
  else if (plane.fuel < 14) warnings.push(['LOW FUEL', '#ffb35c']);
  if (!plane.gearDown && !plane.onGround && plane.y < 130) warnings.push(['GEAR UP — press G', '#ffb35c']);
  if (plane.hull < 35) warnings.push(['HULL CRITICAL', '#ff5a4a']);
  warnings.forEach(([msg, color], i) => {
    if (Math.floor(time * 2.4) % 2 === 0 || i > 0) {
      ctx.font = '800 21px system-ui, sans-serif';
      const w = ctx.measureText(msg).width + 40;
      const x = width / 2 - w / 2, y = height * 0.235 + i * 42;
      ctx.fillStyle = 'rgba(60,16,12,0.72)';
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.roundRect(x, y, w, 34, 9); ctx.fill(); ctx.stroke();
      text(ctx, msg, width / 2, y + 24, 20, color, 'center', 800);
    }
  });
  // Ground-roll hint until first liftoff of the sortie.
  if (plane.onGround && plane.speed < 2 && game.run.elapsed < 20 && !game.run.finished) {
    text(ctx, 'SHIFT / +  throttle up   ·   ↑ pull up at 55 knots   ·   SPACE brake',
      width / 2, height - 34, 16, 'rgba(246,239,221,0.92)', 'center', 700);
  }
}

// ---------- Screens ----------

export function drawTitle(ctx, width, height, game) {
  const { buttons, selectedMission } = game;
  // Title block, top-left over the live valley.
  text(ctx, 'DAWNLIGHT', 56, 108, 64, INK, 'left', 800);
  text(ctx, 'COURIER', 56, 172, 64, GOLD, 'left', 800);
  text(ctx, 'Mail, medicine and mercy flights over the Kestrel valley.',
    58, 206, 19, 'rgba(246,239,221,0.95)', 'left', 600);
  text(ctx, 'Pick a sortie — keys 1–4 or click.  ENTER flies the highlighted one.',
    58, 234, 15.5, '#d8e2ec', 'left', 600);

  // Mission cards along the bottom.
  const cardW = Math.min(292, (width - 120) / 4), cardH = 168;
  const startX = (width - (cardW * 4 + 54)) / 2, y = height - cardH - 92;
  MISSIONS.forEach((mission, i) => {
    const x = startX + i * (cardW + 18);
    const selected = i === selectedMission;
    ctx.fillStyle = selected ? 'rgba(38,44,58,0.92)' : 'rgba(18,24,34,0.78)';
    ctx.strokeStyle = selected ? GOLD : 'rgba(255,220,160,0.35)';
    ctx.lineWidth = selected ? 2.6 : 1.2;
    ctx.beginPath(); ctx.roundRect(x, y, cardW, cardH, 14); ctx.fill(); ctx.stroke();
    text(ctx, `${i + 1} · ${mission.tag}`, x + 18, y + 32, 12.5, GOLD, 'left', 800);
    text(ctx, mission.name, x + 18, y + 60, 20, INK, 'left', 800);
    wrapText(ctx, mission.brief, x + 18, y + 86, cardW - 36, 17, 13.5, '#d8e2ec');
    const facts = `Fuel ${mission.fuel}%${mission.timeLimit ? ` · ${formatClock(mission.timeLimit)} limit` : ''} · ${mission.steps.length} objectives`;
    text(ctx, facts, x + 18, y + cardH - 16, 12, '#9fb0c0', 'left', 700);
    buttons.push({ x, y, w: cardW, h: cardH, action: `mission-${i}` });
  });

  // Controls strip.
  const stripW = Math.min(1120, width - 48);
  panel(ctx, width / 2 - stripW / 2, height - 72, stripW, 52, 12);
  text(ctx, 'Arrows pitch and bank · Q E rudder · SHIFT/CTRL or wheel throttle · hold mouse to steer · G gear · C cockpit · SPACE drop/brake · P pause',
    width / 2, height - 39, 14.5, INK, 'center', 600);
}

function wrapText(ctx, str, x, y, maxWidth, lineHeight, size, color) {
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = 'left';
  const words = str.split(' ');
  let line = '', cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, cy);
}

export function drawPause(ctx, width, height, game) {
  ctx.fillStyle = 'rgba(10,14,22,0.55)';
  ctx.fillRect(0, 0, width, height);
  const w = 520, h = 430, x = width / 2 - w / 2, y = height / 2 - h / 2;
  panel(ctx, x, y, w, h, 18);
  text(ctx, 'PAUSED', width / 2, y + 62, 36, GOLD, 'center', 800);
  const lines = [
    ['↑ / ↓  or  W / S', 'pitch (pull up / push down)'],
    ['← / →  or  A / D', 'bank left / right'],
    ['Q / E', 'rudder — steer on the ground'],
    ['SHIFT / CTRL,  + / −,  wheel', 'throttle'],
    ['Hold mouse', 'steer toward the pointer'],
    ['SPACE', 'drop crate · brake on ground'],
    ['G', 'landing gear'],
    ['C', 'chase / cockpit camera'],
    ['M', 'mute sound'],
  ];
  lines.forEach(([key, what], i) => {
    text(ctx, key, x + 44, y + 112 + i * 30, 15.5, '#ffe9b8', 'left', 700);
    text(ctx, what, x + 268, y + 112 + i * 30, 15.5, INK, 'left', 600);
  });
  drawButton(ctx, game, width / 2 - 210, y + h - 66, 196, 44, 'Resume (P)', 'resume');
  drawButton(ctx, game, width / 2 + 14, y + h - 66, 196, 44, 'Abandon sortie', 'title');
}

export function drawButton(ctx, game, x, y, w, h, label, action, primary = false) {
  const hover = game.mouse.x >= x && game.mouse.x <= x + w && game.mouse.y >= y && game.mouse.y <= y + h;
  ctx.fillStyle = primary || hover ? GOLD : 'rgba(38,44,58,0.92)';
  ctx.strokeStyle = 'rgba(255,220,160,0.6)';
  ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 11); ctx.fill(); ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 7, 17, primary || hover ? '#1c2430' : INK, 'center', 800);
  game.buttons.push({ x, y, w, h, action });
}

export function drawDebrief(ctx, width, height, game) {
  const { plane, run } = game;
  const { total, grade } = gradeRun(run, plane);
  const w = 560, x = width - w - 56, y = height * 0.13;
  const h = 150 + run.log.length * 30 + 150;
  panel(ctx, x, y, w, h, 18);
  text(ctx, 'SORTIE COMPLETE', x + 34, y + 52, 30, GOLD, 'left', 800);
  text(ctx, `${run.mission.name} · ${formatClock(run.elapsed)} · hull ${Math.round(plane.hull)}% · fuel ${Math.round(plane.fuel)}%`,
    x + 34, y + 82, 15.5, '#d8e2ec', 'left', 600);
  run.log.forEach((entry, i) => {
    const ly = y + 122 + i * 30;
    text(ctx, '✓', x + 34, ly, 16, '#7fd08a', 'left', 800);
    text(ctx, entry.label, x + 60, ly, 15.5, INK, 'left', 600);
    text(ctx, `+${entry.points}`, x + w - 34, ly, 15.5, '#ffe9b8', 'right', 800);
  });
  const by = y + 122 + run.log.length * 30 + 16;
  ctx.strokeStyle = 'rgba(255,220,160,0.4)';
  ctx.beginPath(); ctx.moveTo(x + 34, by); ctx.lineTo(x + w - 34, by); ctx.stroke();
  text(ctx, `TOTAL ${total}`, x + 34, by + 44, 26, INK, 'left', 800);
  // Grade stamp.
  ctx.save();
  ctx.translate(x + w - 92, by + 34);
  ctx.rotate(-0.14);
  ctx.strokeStyle = grade === 'S' ? GOLD : '#7fd08a';
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.arc(0, 0, 40, 0, Math.PI * 2); ctx.stroke();
  text(ctx, grade, 0, 17, 46, grade === 'S' ? GOLD : '#7fd08a', 'center', 800);
  ctx.restore();
  drawButton(ctx, game, x + 34, y + h - 68, 230, 46, 'Fly it again', 'again', true);
  drawButton(ctx, game, x + w - 264, y + h - 68, 230, 46, 'Choose sortie', 'title');
}

export function drawCrash(ctx, width, height, game) {
  const { plane, run } = game;
  ctx.fillStyle = 'rgba(24,10,8,0.42)';
  ctx.fillRect(0, 0, width, height);
  const w = 580, h = 300, x = width / 2 - w / 2, y = height * 0.30;
  panel(ctx, x, y, w, h, 18);
  text(ctx, run.failed ? 'SORTIE FAILED' : 'DOWN IN THE VALLEY', width / 2, y + 62, 32, '#ff9a7a', 'center', 800);
  wrapText(ctx, run.failed || plane.crashReason, x + 48, y + 104, w - 96, 24, 18, INK);
  text(ctx, `Objectives done: ${run.stepIndex} of ${run.mission.steps.length} · score ${run.score} · ${formatClock(run.elapsed)}`,
    width / 2, y + 178, 15.5, '#d8e2ec', 'center', 600);
  drawButton(ctx, game, width / 2 - 238, y + h - 74, 226, 48, 'Try again (R)', 'again', true);
  drawButton(ctx, game, width / 2 + 12, y + h - 74, 226, 48, 'Choose sortie', 'title');
}
