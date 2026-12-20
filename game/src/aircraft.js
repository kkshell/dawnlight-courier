// The aeroplane herself, drawn as code: a cream-and-crimson high-wing courier
// plane from the chase camera (banking, prop blur, lit nav lights, gear), and
// the cockpit view with a lit instrument panel for final approaches.
import { clamp, lerp } from './util.js';

// Chase view: the plane sits low-centre, large in frame, rolling with the bank.
export function drawChasePlane(ctx, width, height, plane, time, offsetX = 0, offsetY = 0) {
  const cx = width / 2 + offsetX + Math.sin(plane.roll) * width * 0.012;
  const cy = height * 0.685 + offsetY + clamp(plane.pitch, -0.5, 0.5) * height * 0.045;
  const s = Math.min(width, height) / 760;   // plane scale unit
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(-plane.roll * 0.92);
  ctx.scale(s, s);

  const cream = '#f3e7cf', crimson = '#b83a34', dark = '#3a3f47';
  const bodyShadow = '#cdbb96', wingShade = '#e2d2ae';

  // Tailplane and fin, behind the fuselage.
  ctx.fillStyle = crimson;
  ctx.beginPath();
  ctx.moveTo(-112, 74); ctx.lineTo(-28, 56); ctx.lineTo(28, 56); ctx.lineTo(112, 74);
  ctx.lineTo(98, 90); ctx.lineTo(-98, 90); ctx.closePath(); ctx.fill();
  // (The fin is drawn after the fuselage: from behind, it rises toward us.)

  // Main wing: broad, slight dihedral, crimson tips, aileron lines.
  const wing = (side) => {
    ctx.beginPath();
    ctx.moveTo(side * 26, -34);
    ctx.lineTo(side * 240, -54);
    ctx.quadraticCurveTo(side * 262, -52, side * 260, -36);
    ctx.lineTo(side * 252, -14);
    ctx.lineTo(side * 30, 8);
    ctx.closePath();
  };
  ctx.fillStyle = wingShade;
  wing(-1); ctx.fill();
  ctx.fillStyle = cream;
  wing(1); ctx.fill();
  for (const side of [-1, 1]) {
    ctx.fillStyle = crimson;
    ctx.beginPath();
    ctx.moveTo(side * 238, -54); ctx.lineTo(side * 240, -54);
    ctx.quadraticCurveTo(side * 262, -52, side * 260, -36);
    ctx.lineTo(side * 252, -14); ctx.lineTo(side * 240, -18);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(90,70,50,0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(side * 120, -44); ctx.lineTo(side * 124, -8);
    ctx.moveTo(side * 196, -50); ctx.lineTo(side * 198, -12);
    ctx.stroke();
    // Wing struts down to the fuselage.
    ctx.strokeStyle = '#8a7a5c';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(side * 128, -16); ctx.lineTo(side * 30, 44);
    ctx.stroke();
  }

  // Fuselage: tapered body seen from behind-above, cheatline stripe.
  const bodyGrad = ctx.createLinearGradient(-52, 0, 52, 0);
  bodyGrad.addColorStop(0, bodyShadow);
  bodyGrad.addColorStop(0.42, cream);
  bodyGrad.addColorStop(0.72, '#fff6e0');
  bodyGrad.addColorStop(1, bodyShadow);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(0, -118);
  ctx.quadraticCurveTo(46, -104, 50, -44);
  ctx.quadraticCurveTo(52, 26, 30, 74);
  ctx.quadraticCurveTo(14, 96, 0, 98);
  ctx.quadraticCurveTo(-14, 96, -30, 74);
  ctx.quadraticCurveTo(-52, 26, -50, -44);
  ctx.quadraticCurveTo(-46, -104, 0, -118);
  ctx.fill();
  ctx.fillStyle = crimson;
  ctx.beginPath();
  ctx.moveTo(-50, 6); ctx.quadraticCurveTo(0, 20, 50, 6);
  ctx.lineTo(46, 30); ctx.quadraticCurveTo(0, 44, -46, 30);
  ctx.closePath(); ctx.fill();

  // Vertical fin rising from the rear fuselage, registration on the side.
  ctx.fillStyle = cream;
  ctx.strokeStyle = crimson;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-13, 92);
  ctx.quadraticCurveTo(-12, 34, 2, 8);
  ctx.quadraticCurveTo(16, 30, 15, 92);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = crimson;
  ctx.font = 'bold 14px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('DC-7', 1, 52);

  // Cabin windows and windscreen, catching the dawn.
  const glass = ctx.createLinearGradient(0, -112, 0, -40);
  glass.addColorStop(0, '#bfe0ee');
  glass.addColorStop(0.55, '#5d84a0');
  glass.addColorStop(1, '#33475c');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(-34, -66);
  ctx.quadraticCurveTo(-30, -106, 0, -112);
  ctx.quadraticCurveTo(30, -106, 34, -66);
  ctx.quadraticCurveTo(0, -54, -34, -66);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,220,170,0.55)';
  ctx.beginPath();
  ctx.ellipse(14, -88, 13, 20, 0.5, 0, Math.PI * 2);
  ctx.fill();
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#46617a';
    ctx.beginPath();
    ctx.ellipse(side * 44, -34, 7, 13, side * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(side * 46, -6, 6, 11, side * 0.18, 0, Math.PI * 2);
    ctx.fill();
  }

  // Engine cowling and spinning propeller blur ahead of the nose.
  ctx.fillStyle = crimson;
  ctx.beginPath();
  ctx.ellipse(0, -116, 30, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  const propBlur = 0.16 + plane.throttle * 0.30;
  ctx.fillStyle = `rgba(40,42,48,${propBlur})`;
  ctx.beginPath();
  ctx.ellipse(0, -122, 96, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = `rgba(240,230,205,${0.35 + plane.throttle * 0.4})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(0, -122, 96, 9, 0, Math.PI * 0.08, Math.PI * 0.92);
  ctx.stroke();
  ctx.fillStyle = '#2c2f36';
  ctx.beginPath();
  ctx.ellipse(0, -120, 9, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  // Landing gear: legs, spats and wheels when down; tucked hint when up.
  if (plane.gearDown) {
    for (const side of [-1, 1]) {
      ctx.strokeStyle = dark;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(side * 30, 52); ctx.lineTo(side * 58, 104);
      ctx.stroke();
      ctx.fillStyle = crimson;
      ctx.beginPath();
      ctx.ellipse(side * 60, 112, 15, 24, side * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22252b';
      ctx.beginPath();
      ctx.ellipse(side * 60, 128, 12, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#c9ccd2';
      ctx.beginPath();
      ctx.ellipse(side * 60, 128, 4.5, 4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = dark;
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(0, 84); ctx.lineTo(0, 116); ctx.stroke();
    ctx.fillStyle = '#22252b';
    ctx.beginPath(); ctx.ellipse(0, 122, 8, 9, 0, 0, Math.PI * 2); ctx.fill();
  }

  // Navigation lights: red port, green starboard, white tail strobe.
  const strobe = (time % 1.1) < 0.07;
  const light = (x, y, color, r, glow) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r * glow);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r * glow, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(x, y, r * 0.42, 0, Math.PI * 2); ctx.fill();
  };
  light(-258, -32, 'rgba(255,70,55,0.9)', 7, 3.4);
  light(258, -32, 'rgba(60,255,140,0.9)', 7, 3.4);
  if (strobe) light(0, 96, 'rgba(255,255,255,0.95)', 8, 4.2);

  // Exhaust wisps when working hard.
  if (plane.throttle > 0.55 && !plane.onGround) {
    ctx.fillStyle = 'rgba(235,230,222,0.12)';
    for (let i = 0; i < 5; i++) {
      const t = ((time * 2.4 + i / 5) % 1);
      ctx.beginPath();
      ctx.ellipse(24 + t * 20, 64 + t * 52, 4 + t * 12, 3 + t * 7, 0.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// Cockpit view: windscreen frame, nose and prop, and a lit panel of gauges.
export function drawCockpit(ctx, width, height, plane, time) {
  const panelTop = height * 0.63;
  // Nose and prop blur through the windscreen.
  const noseY = panelTop + height * 0.015;
  ctx.fillStyle = 'rgba(40,42,48,0.30)';
  ctx.beginPath();
  ctx.ellipse(width / 2, noseY - height * 0.055, width * 0.21, height * 0.028, 0, 0, Math.PI * 2);
  ctx.fill();
  const noseGrad = ctx.createLinearGradient(width * 0.4, 0, width * 0.6, 0);
  noseGrad.addColorStop(0, '#8e2f2b');
  noseGrad.addColorStop(0.5, '#c2453e');
  noseGrad.addColorStop(1, '#8e2f2b');
  ctx.fillStyle = noseGrad;
  ctx.beginPath();
  ctx.moveTo(width * 0.435, panelTop + 4);
  ctx.quadraticCurveTo(width * 0.47, noseY - height * 0.075, width / 2, noseY - height * 0.082);
  ctx.quadraticCurveTo(width * 0.53, noseY - height * 0.075, width * 0.565, panelTop + 4);
  ctx.closePath();
  ctx.fill();

  // Windscreen pillars and glareshield.
  ctx.fillStyle = '#23262d';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(width / 2 + side * width * 0.5, 0);
    ctx.lineTo(width / 2 + side * width * 0.415, 0);
    ctx.lineTo(width / 2 + side * width * 0.30, panelTop);
    ctx.lineTo(width / 2 + side * width * 0.5, panelTop);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillRect(0, 0, width, height * 0.035);
  ctx.fillStyle = '#2c2f37';
  ctx.beginPath();
  ctx.moveTo(0, panelTop + height * 0.02);
  ctx.quadraticCurveTo(width / 2, panelTop - height * 0.045, width, panelTop + height * 0.02);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();
  // Panel face with a warm instrument glow.
  const panelGrad = ctx.createLinearGradient(0, panelTop, 0, height);
  panelGrad.addColorStop(0, '#343945');
  panelGrad.addColorStop(1, '#1d2027');
  ctx.fillStyle = panelGrad;
  ctx.fillRect(width * 0.06, panelTop + height * 0.035, width * 0.88, height - panelTop);

  const knots = plane.speed * 1.944;
  const feet = Math.max(0, plane.y * 3.281);
  const headingDeg = ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
  const gy = panelTop + height * 0.155;
  const gr = Math.min(width, height) * 0.082;
  drawGauge(ctx, width * 0.20, gy, gr, 'AIRSPEED', 'knots', knots / 170, Math.round(knots));
  drawAttitude(ctx, width * 0.375, gy, gr * 1.12, plane);
  drawGauge(ctx, width * 0.545, gy, gr, 'ALTITUDE', 'feet', (feet % 1000) / 1000, Math.round(feet));
  drawCompassGauge(ctx, width * 0.70, gy, gr, headingDeg);
  drawGauge(ctx, width * 0.845, gy, gr * 0.86, 'VERT SPEED', 'ft/min',
    clamp(0.5 + plane.verticalSpeed * 3.281 * 60 / 4000, 0, 1),
    Math.round(plane.verticalSpeed * 3.281 * 60 / 10) * 10);

  // Throttle quadrant, fuel and gear lights along the panel bottom.
  const barY = height * 0.932;
  panelBar(ctx, width * 0.14, barY, width * 0.16, plane.throttle, '#ffc94d', 'THROTTLE');
  panelBar(ctx, width * 0.36, barY, width * 0.16, plane.fuel / 100, plane.fuel < 18 ? '#ff5a4a' : '#7fd08a', 'FUEL');
  panelBar(ctx, width * 0.58, barY, width * 0.16, plane.hull / 100, plane.hull < 40 ? '#ff5a4a' : '#8fc3e8', 'HULL');
  const gearLit = plane.gearDown;
  ctx.fillStyle = gearLit ? '#69e58a' : '#4a4f58';
  ctx.beginPath();
  ctx.arc(width * 0.83, barY + 4, 9, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#cfd6df';
  ctx.font = `600 ${Math.max(11, height * 0.016)}px system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(gearLit ? 'GEAR DOWN' : 'GEAR UP', width * 0.83 + 16, barY + 9);
  // Yoke hint at the bottom centre.
  ctx.strokeStyle = '#14161b';
  ctx.lineWidth = height * 0.02;
  ctx.beginPath();
  ctx.arc(width / 2, height * 1.10, height * 0.155, Math.PI * 1.18, Math.PI * 1.82);
  ctx.stroke();
}

function panelBar(ctx, x, y, w, frac, color, label) {
  ctx.fillStyle = '#14161c';
  ctx.fillRect(x, y, w, 13);
  ctx.fillStyle = color;
  ctx.fillRect(x + 2, y + 2, (w - 4) * clamp(frac, 0, 1), 9);
  ctx.fillStyle = '#aeb8c4';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 6);
}

function gaugeFace(ctx, x, y, r, label, unit) {
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, '#3d4656');
  g.addColorStop(1, '#14181f');
  ctx.fillStyle = '#0e1014';
  ctx.beginPath(); ctx.arc(x, y, r + 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,130,0.5)';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x, y, r - 1, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#e8dcc2';
  ctx.font = `700 ${Math.max(10, r * 0.21)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + r * 0.52);
  ctx.fillStyle = '#9fb0c0';
  ctx.font = `${Math.max(9, r * 0.17)}px system-ui, sans-serif`;
  ctx.fillText(unit, x, y + r * 0.76);
  // Tick ring.
  ctx.strokeStyle = '#d8e2ec';
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.lineWidth = i % 5 === 0 ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82);
    ctx.lineTo(x + Math.cos(a) * r * 0.94, y + Math.sin(a) * r * 0.94);
    ctx.stroke();
  }
}

function drawGauge(ctx, x, y, r, label, unit, frac, value) {
  gaugeFace(ctx, x, y, r, label, unit);
  const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = '#ffd98a';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(a) * r * 0.18, y - Math.sin(a) * r * 0.18);
  ctx.lineTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
  ctx.stroke();
  ctx.fillStyle = '#f4ead2';
  ctx.beginPath(); ctx.arc(x, y, r * 0.09, 0, Math.PI * 2); ctx.fill();
  ctx.font = `700 ${Math.max(13, r * 0.3)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(String(value), x, y - r * 0.28);
}

function drawAttitude(ctx, x, y, r, plane) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(-plane.roll);
  const pitchPx = clamp(plane.pitch, -0.6, 0.6) * r * 1.5;
  ctx.fillStyle = '#5d8fc0';
  ctx.fillRect(-r * 1.4, -r * 1.4 + pitchPx, r * 2.8, r * 1.4);
  ctx.fillStyle = '#8a6a48';
  ctx.fillRect(-r * 1.4, pitchPx, r * 2.8, r * 1.4);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.4, pitchPx); ctx.lineTo(r * 1.4, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#0e1014';
  ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(x, y, r + 2, 0, Math.PI * 2); ctx.stroke();
  // Fixed aircraft symbol.
  ctx.strokeStyle = '#ffd98a';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x - r * 0.2, y + r * 0.14);
  ctx.moveTo(x + r * 0.62, y); ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.2, y + r * 0.14);
  ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#e8dcc2';
  ctx.font = `700 ${Math.max(10, r * 0.19)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText('ATTITUDE', x, y + r * 0.86);
}

function drawCompassGauge(ctx, x, y, r, headingDeg) {
  gaugeFace(ctx, x, y, r, 'HEADING', 'degrees');
  const points = ['N', 'E', 'S', 'W'];
  ctx.font = `700 ${Math.max(12, r * 0.26)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  for (let i = 0; i < 4; i++) {
    const a = -Math.PI / 2 + (i * 90 - headingDeg) * Math.PI / 180;
    ctx.fillStyle = i === 0 ? '#ff8a70' : '#e8dcc2';
    ctx.fillText(points[i], x + Math.cos(a) * r * 0.66, y + Math.sin(a) * r * 0.66 + r * 0.09);
  }
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath();
  ctx.moveTo(x, y - r * 0.96);
  ctx.lineTo(x - r * 0.1, y - r * 0.8);
  ctx.lineTo(x + r * 0.1, y - r * 0.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f4ead2';
  ctx.font = `700 ${Math.max(13, r * 0.3)}px system-ui, sans-serif`;
  ctx.fillText(`${String(Math.round(headingDeg)).padStart(3, '0')}°`, x, y + r * 0.14);
}
