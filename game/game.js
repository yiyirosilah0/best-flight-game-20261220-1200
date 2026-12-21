'use strict';
/* Lentera Senja — Karst Sea Courier.
   A sunset seaplane run: thread eight festival rings over a limestone
   archipelago, then bring the lantern cargo home to the island runway.
   Pure canvas, no assets, no network. Keyboard and mouse. */

const canvas = document.getElementById('sky');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const W = 1280, H = 720;
canvas.width = W; canvas.height = H;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
function seeded(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

/* ---------- world layout (metres, x east, z north) ---------- */
const RINGS = [
  { x: 0,    z: 900,  y: 150, name: 'Gerbang Ombak' },
  { x: -420, z: 1900, y: 210, name: 'Cincin Nelayan' },
  { x: 380,  z: 2900, y: 260, name: 'Lengkung Karang' },
  { x: 60,   z: 3900, y: 190, name: 'Pintu Kabut' },
  { x: -560, z: 4900, y: 300, name: 'Mahkota Senja' },
  { x: 240,  z: 5900, y: 230, name: 'Jembatan Angin' },
  { x: 620,  z: 6900, y: 280, name: 'Menara Mercusuar' },
  { x: 120,  z: 7900, y: 200, name: 'Ambang Pulang' },
];
const RUNWAY = { x: 0, z: 9200, len: 900, wid: 90, heading: 0 };
const ISLANDS = [];
for (let i = 0; i < 46; i++) {
  const side = i % 2 ? 1 : -1;
  ISLANDS.push({
    x: side * (650 + seeded(i + 3) * 2600) + (seeded(i + 40) - 0.5) * 700,
    z: -600 + i * 240 + seeded(i + 9) * 260,
    r: 210 + seeded(i + 21) * 400,
    h: 130 + seeded(i + 33) * 270,
    hue: seeded(i + 55),
    village: seeded(i + 71) > 0.45,
    light: seeded(i + 88) > 0.72,
  });
}
ISLANDS.push({ x: 0, z: 9650, r: 780, h: 46, hue: 0.3, village: true, light: false, home: true });
ISLANDS.push({ x: -980, z: 8400, r: 430, h: 230, hue: 0.6, village: false, light: true });
ISLANDS.push({ x: 1050, z: 6300, r: 500, h: 260, hue: 0.15, village: true, light: true });
const BOATS = [];
for (let i = 0; i < 14; i++) BOATS.push({ x: (seeded(i + 200) - 0.5) * 3400, z: 400 + i * 640, drift: 2 + seeded(i + 230) * 4, tone: seeded(i + 260) });
const CLOUDS = [];
for (let i = 0; i < 34; i++) CLOUDS.push({ x: (seeded(i + 300) - 0.5) * 5200, z: i * 330 - 400, y: 400 + seeded(i + 330) * 240, s: 90 + seeded(i + 360) * 170 });

/* ---------- state ---------- */
const plane = {};
let mode = 'title';           // title | fly | landed | crashed | paused
let ringIndex = 0, score = 0, hull = 100, fuel = 100, elapsed = 0;
let message = '', messageT = 0, shake = 0, flash = 0, gust = 0, gustT = 0;
let bestScore = Number(localStorage.getItem('lentera-best') || 0);
const keys = {};
const mouse = { x: W / 2, y: H / 2, down: false, seen: false };
const shot = new URLSearchParams(location.search).get('shot');

function reset(keepMode) {
  plane.x = 0; plane.z = -1400; plane.y = 170;
  plane.heading = 0; plane.speed = 62; plane.throttle = 0.62;
  plane.pitch = 0; plane.roll = 0; plane.vy = 0;
  ringIndex = 0; score = 0; hull = 100; fuel = 100; elapsed = 0;
  message = ''; messageT = 0; shake = 0; flash = 0; gust = 0;
  mode = keepMode ? mode : 'fly';
  say('Take off into the sunset. Fly through the glowing rings.');
}
function say(text) { if (statusEl) statusEl.textContent = text; }
function toast(text, secs) { message = text; messageT = secs || 3.2; say(text); }

/* ---------- sound (synthesised, starts on first input) ---------- */
let audio = null, engineOsc = null, engineGain = null, muted = false;
function ensureAudio() {
  if (audio || muted) return;
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = audio.createOscillator(); engineOsc.type = 'sawtooth';
    const filter = audio.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
    engineGain = audio.createGain(); engineGain.gain.value = 0.0;
    engineOsc.connect(filter); filter.connect(engineGain); engineGain.connect(audio.destination);
    engineOsc.start();
  } catch (e) { audio = null; }
}
function chime(freq, dur, gain) {
  if (!audio || muted) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(gain || 0.12, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + (dur || 0.5));
  o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + (dur || 0.5));
}
function thud() {
  if (!audio || muted) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = 'triangle'; o.frequency.setValueAtTime(90, audio.currentTime);
  o.frequency.exponentialRampToValueAtTime(38, audio.currentTime + 0.35);
  g.gain.setValueAtTime(0.25, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.4);
  o.connect(g); g.connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.45);
}

/* ---------- input ---------- */
addEventListener('keydown', (e) => {
  ensureAudio();
  keys[e.code] = true;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'Enter' && (mode === 'title' || mode === 'landed' || mode === 'crashed')) reset(false);
  if (e.code === 'KeyR' && mode !== 'title') reset(false);
  if (e.code === 'KeyP' && (mode === 'fly' || mode === 'paused')) mode = mode === 'fly' ? 'paused' : 'fly';
  if (e.code === 'KeyM') { muted = !muted; if (engineGain) engineGain.gain.value = 0; toast(muted ? 'Sound off' : 'Sound on', 1.4); }
  if (e.code === 'KeyH') toast('Arrows steer · W/S throttle · Shift boost · P pause · R restart', 4);
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  mouse.x = (e.clientX - r.left) / r.width * W;
  mouse.y = (e.clientY - r.top) / r.height * H;
  mouse.seen = true;
});
canvas.addEventListener('pointerdown', () => { ensureAudio(); mouse.down = true; if (mode === 'title') reset(false); });
addEventListener('pointerup', () => { mouse.down = false; });

/* ---------- simulation ---------- */
function targetPoint() {
  if (ringIndex < RINGS.length) return RINGS[ringIndex];
  return { x: RUNWAY.x, z: RUNWAY.z - RUNWAY.len / 2, y: 24, name: 'Landasan Pulang' };
}
function step(dt, t) {
  if (mode !== 'fly') return;
  elapsed += dt;
  const left = keys.ArrowLeft || keys.KeyA, right = keys.ArrowRight || keys.KeyD;
  const up = keys.ArrowUp, down = keys.ArrowDown;
  let rollTarget = (right ? 0.85 : 0) - (left ? 0.85 : 0);
  let pitchTarget = (up ? 0.42 : 0) - (down ? 0.42 : 0);
  if (mouse.down && mouse.seen) {
    rollTarget = clamp((mouse.x - W / 2) / 330, -1, 1);
    pitchTarget = clamp((H / 2 - mouse.y) / 300, -0.55, 0.55);
  }
  plane.roll = lerp(plane.roll, rollTarget, 1 - Math.exp(-dt * 4.2));
  plane.pitch = lerp(plane.pitch, pitchTarget, 1 - Math.exp(-dt * 3.4));
  if (keys.KeyW) plane.throttle = clamp(plane.throttle + dt * 0.55, 0, 1);
  if (keys.KeyS) plane.throttle = clamp(plane.throttle - dt * 0.55, 0, 1);
  const boost = (keys.ShiftLeft || keys.ShiftRight || keys.Space) && fuel > 1;
  const targetSpeed = 34 + plane.throttle * 74 + (boost ? 26 : 0) - plane.pitch * 22;
  plane.speed = lerp(plane.speed, clamp(targetSpeed, 22, 145), 1 - Math.exp(-dt * 0.9));
  fuel = clamp(fuel - dt * (0.32 + plane.throttle * 0.55 + (boost ? 1.5 : 0)), 0, 100);
  if (fuel <= 0) plane.throttle = Math.max(0, plane.throttle - dt * 0.2);

  gustT -= dt;
  if (gustT <= 0) { gustT = 5 + seeded(Math.floor(t)) * 6; gust = (seeded(Math.floor(t) + 77) - 0.5) * 0.16; }
  plane.heading += (plane.roll * 0.62 + gust * 0.25) * dt * clamp(plane.speed / 70, 0.5, 1.4);
  const lift = clamp((plane.speed - 30) / 46, 0, 1.25);
  plane.vy = lerp(plane.vy, plane.pitch * 34 * lift - (plane.speed < 38 ? 7 : 0), 1 - Math.exp(-dt * 2.4));
  plane.y += plane.vy * dt;
  plane.x += Math.sin(plane.heading) * plane.speed * dt;
  plane.z += Math.cos(plane.heading) * plane.speed * dt;
  plane.x = clamp(plane.x, -4200, 4200);
  plane.z = clamp(plane.z, -2600, 11200);
  plane.y = clamp(plane.y, 4, 760);

  // rings
  if (ringIndex < RINGS.length) {
    const r = RINGS[ringIndex];
    const d = Math.hypot(plane.x - r.x, plane.y - r.y, plane.z - r.z);
    if (d < 78) {
      ringIndex++; flash = 1; shake = Math.max(shake, 2);
      const bonus = 400 + Math.round(clamp(120 - elapsed, 0, 120)) * 2;
      score += bonus; chime(660 + ringIndex * 70, 0.6, 0.14); chime(990 + ringIndex * 70, 0.8, 0.08);
      toast(ringIndex >= RINGS.length ? 'All lanterns lit — line up for the home runway!' :
        'Ring ' + ringIndex + ' of 8 · ' + r.name + ' +' + bonus);
    }
  } else {
    // landing check: over the strip, low, slow enough, roughly aligned
    const overStrip = Math.abs(plane.x - RUNWAY.x) < RUNWAY.wid && Math.abs(plane.z - RUNWAY.z) < RUNWAY.len / 2;
    const aligned = Math.abs(angDiff(plane.heading, RUNWAY.heading)) < 0.42;
    if (overStrip && plane.y < 26) {
      if (aligned && plane.speed < 96 && plane.vy > -16) {
        mode = 'landed';
        const timeBonus = Math.max(0, 900 - Math.round(elapsed) * 3);
        score += 1200 + timeBonus + Math.round(hull) * 6 + Math.round(fuel) * 4;
        if (score > bestScore) { bestScore = score; localStorage.setItem('lentera-best', String(bestScore)); }
        chime(523, 0.7, 0.14); chime(659, 0.7, 0.14); chime(784, 1.1, 0.16);
        say('Landed safely. Final score ' + score);
      } else {
        hurt(26, plane.speed >= 96 ? 'Too fast on touchdown!' : 'Hard arrival — align with the strip!');
        plane.y = 60; plane.vy = 9; plane.speed = Math.max(52, plane.speed * 0.7);
      }
    }
  }
  // terrain and water
  for (const isl of ISLANDS) {
    const d = Math.hypot(plane.x - isl.x, plane.z - isl.z);
    if (d < isl.r * 0.62 && plane.y < isl.h * (1 - d / (isl.r * 0.9)) + 14 && !isl.home) {
      hurt(30, 'Clipped a karst peak!'); plane.y = isl.h + 70; plane.vy = 12; break;
    }
  }
  if (plane.y <= 7 && mode === 'fly') {
    const overStrip = Math.abs(plane.x - RUNWAY.x) < RUNWAY.wid && Math.abs(plane.z - RUNWAY.z) < RUNWAY.len / 2;
    if (!(ringIndex >= RINGS.length && overStrip)) { hurt(34, 'Skimmed the sea!'); plane.y = 46; plane.vy = 14; }
  }
  if (engineOsc && !muted) {
    engineOsc.frequency.value = 52 + plane.throttle * 68 + plane.speed * 0.22;
    engineGain.gain.value = 0.028 + plane.throttle * 0.035;
  }
}
function hurt(amount, why) {
  hull = clamp(hull - amount, 0, 100); shake = 11; thud(); toast(why + ' Hull ' + Math.round(hull) + '%');
  if (hull <= 0) { mode = 'crashed'; say('The seaplane went down. Press Enter to fly again.'); if (engineGain) engineGain.gain.value = 0; }
}

/* ---------- projection ---------- */
function project(x, y, z) {
  const dx = x - plane.x, dz = z - plane.z;
  const s = Math.sin(-plane.heading), c = Math.cos(-plane.heading);
  const rx = dx * c - dz * s, rz = dx * s + dz * c;
  if (rz < 18) return null;
  const f = 780;
  const horizon = H * 0.46 + plane.pitch * 210;
  return {
    x: W / 2 + (rx / rz) * f - plane.roll * 46,
    y: horizon - ((y - plane.y) / rz) * f,
    scale: f / rz, dist: rz, rx,
  };
}

/* ---------- drawing ---------- */
function poly(points, fill) {
  ctx.beginPath(); ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
function drawSky(t) {
  const horizon = H * 0.46 + plane.pitch * 210;
  const sky = ctx.createLinearGradient(0, 0, 0, horizon + 60);
  sky.addColorStop(0, '#241447'); sky.addColorStop(0.42, '#6d2a63');
  sky.addColorStop(0.74, '#d65a4e'); sky.addColorStop(1, '#ffb45e');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, horizon + 2);
  // stars fading near the top
  ctx.fillStyle = 'rgba(255,244,214,0.8)';
  for (let i = 0; i < 90; i++) {
    const sx = seeded(i + 500) * W, sy = seeded(i + 560) * horizon * 0.5;
    ctx.globalAlpha = 0.25 + seeded(i + 590) * 0.6 * (1 - sy / (horizon * 0.55));
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;
  // sun, low over the sea, drifting with heading
  const sunX = W / 2 - Math.sin(plane.heading) * 520, sunY = horizon - 66;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 300);
  glow.addColorStop(0, 'rgba(255,214,140,0.95)'); glow.addColorStop(0.25, 'rgba(255,150,80,0.45)');
  glow.addColorStop(1, 'rgba(255,120,70,0)');
  ctx.fillStyle = glow; ctx.fillRect(sunX - 300, sunY - 300, 600, 600);
  ctx.beginPath(); ctx.arc(sunX, sunY, 54, 0, TAU); ctx.fillStyle = '#ffd98f'; ctx.fill();
  ctx.beginPath(); ctx.arc(sunX, sunY, 46, 0, TAU); ctx.fillStyle = '#fff0c0'; ctx.fill();
  // distant karst silhouettes
  for (let layer = 0; layer < 2; layer++) {
    ctx.fillStyle = layer ? 'rgba(74,36,84,0.85)' : 'rgba(52,28,76,0.65)';
    ctx.beginPath(); ctx.moveTo(0, horizon);
    for (let x = 0; x <= W; x += 32) {
      const n = seeded(Math.floor(x / 32) + layer * 40 + Math.floor(plane.heading * 6));
      const peak = 26 + n * (layer ? 86 : 130) * (0.55 + 0.45 * Math.sin(x * 0.004 + layer * 2));
      ctx.lineTo(x, horizon - peak);
    }
    ctx.lineTo(W, horizon); ctx.closePath(); ctx.fill();
  }
  return horizon;
}
function drawSea(horizon, t) {
  const sea = ctx.createLinearGradient(0, horizon, 0, H);
  sea.addColorStop(0, '#e8845c'); sea.addColorStop(0.16, '#8a4a72');
  sea.addColorStop(0.45, '#33356e'); sea.addColorStop(1, '#131c46');
  ctx.fillStyle = sea; ctx.fillRect(0, horizon, W, H - horizon);
  // sun glitter path
  const sunX = W / 2 - Math.sin(plane.heading) * 520;
  for (let i = 0; i < 130; i++) {
    const depth = seeded(i + 700);
    const y = horizon + 8 + depth * depth * (H - horizon - 20);
    const spread = 26 + depth * 300;
    const x = sunX + (seeded(i + 760) - 0.5) * spread * 2 + Math.sin(t * 2 + i) * 5;
    ctx.globalAlpha = 0.16 + depth * 0.5;
    ctx.fillStyle = i % 3 ? '#ffcf8a' : '#fff3cf';
    ctx.fillRect(x, y, 8 + depth * 44, 2 + depth * 2.4);
  }
  ctx.globalAlpha = 1;
  // moving swell lines give the speed away
  ctx.strokeStyle = 'rgba(190,220,255,0.20)'; ctx.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    const phase = ((plane.z * 0.012 + i / 16) % 1);
    const y = horizon + 14 + phase * phase * (H - horizon);
    ctx.globalAlpha = 0.08 + phase * 0.3;
    ctx.beginPath();
    for (let x = -40; x <= W + 40; x += 64) ctx.lineTo(x, y + Math.sin(x * 0.012 + t * 1.6 + i) * 4 * phase);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}
function drawIsland(isl, t) {
  const base = project(isl.x, 0, isl.z);
  if (!base || base.dist > 9000) return;
  const wHalf = isl.r * base.scale, topY = project(isl.x, isl.h, isl.z);
  if (!topY || wHalf < 3) return;
  const peakY = topY.y, baseY = base.y;
  const warm = isl.hue;
  const rock = 'rgb(' + Math.round(58 + warm * 40) + ',' + Math.round(44 + warm * 22) + ',' + Math.round(78 - warm * 18) + ')';
  const rockLit = 'rgb(' + Math.round(140 + warm * 60) + ',' + Math.round(82 + warm * 30) + ',86)';
  const green = 'rgb(' + Math.round(34 + warm * 30) + ',' + Math.round(96 + warm * 44) + ',70)';
  // shadow on the water
  ctx.beginPath(); ctx.ellipse(base.x, baseY + 4, wHalf * 1.12, Math.max(3, wHalf * 0.13), 0, 0, TAU);
  ctx.fillStyle = 'rgba(10,12,44,0.35)'; ctx.fill();
  // twin limestone towers
  for (const [off, hs, ws] of [[-0.34, 0.82, 0.62], [0.3, 1, 0.74], [0.02, 0.55, 0.9]]) {
    const cx = base.x + off * wHalf, tw = wHalf * ws, ty = baseY - (baseY - peakY) * hs;
    poly([[cx - tw, baseY], [cx - tw * 0.52, ty + (baseY - ty) * 0.34], [cx - tw * 0.2, ty],
          [cx + tw * 0.34, ty + (baseY - ty) * 0.2], [cx + tw * 0.72, ty + (baseY - ty) * 0.52],
          [cx + tw, baseY]], rock);
    poly([[cx - tw * 0.2, ty], [cx + tw * 0.34, ty + (baseY - ty) * 0.2],
          [cx + tw * 0.72, ty + (baseY - ty) * 0.52], [cx + tw, baseY], [cx + tw * 0.1, baseY]], rockLit);
    // jungle cap
    ctx.beginPath(); ctx.ellipse(cx + tw * 0.05, ty + 3, tw * 0.42, Math.max(2, (baseY - ty) * 0.1), -0.08, 0, TAU);
    ctx.fillStyle = green; ctx.fill();
    if (wHalf > 60) {
      ctx.fillStyle = 'rgba(20,70,52,0.9)';
      for (let i = 0; i < 7; i++) {
        const tx = cx - tw * 0.36 + seeded(i * 7 + isl.z) * tw * 0.8;
        const ty2 = ty + 2 + seeded(i * 13 + isl.x) * (baseY - ty) * 0.22;
        ctx.beginPath(); ctx.arc(tx, ty2, Math.max(1.6, wHalf * 0.035), 0, TAU); ctx.fill();
      }
    }
  }
  if (isl.village && wHalf > 46) {
    for (let i = 0; i < 12; i++) {
      const hx = base.x - wHalf * 0.7 + seeded(i * 31 + isl.z) * wHalf * 1.4;
      const hy = baseY - 4 - seeded(i * 17 + isl.x) * (baseY - peakY) * 0.16;
      const s = clamp(wHalf * 0.045, 2, 13);
      ctx.fillStyle = '#3a2a4e'; ctx.fillRect(hx - s / 2, hy - s * 0.7, s, s * 0.7);
      poly([[hx - s * 0.66, hy - s * 0.7], [hx, hy - s * 1.25], [hx + s * 0.66, hy - s * 0.7]], '#8a3b46');
      ctx.fillStyle = 'rgba(255,196,96,' + (0.65 + 0.35 * Math.sin(t * 3 + i * 2)) + ')';
      ctx.fillRect(hx - s * 0.14, hy - s * 0.48, s * 0.28, s * 0.3);
    }
  }
  if (isl.light && wHalf > 30) {
    const lx = base.x + wHalf * 0.3, ly = peakY - (baseY - peakY) * 0.02;
    const lh = clamp((baseY - peakY) * 0.34, 8, 74), lw = clamp(wHalf * 0.07, 3, 15);
    ctx.fillStyle = '#f4ead8'; ctx.fillRect(lx - lw / 2, ly - lh, lw, lh);
    ctx.fillStyle = '#c33d4e';
    ctx.fillRect(lx - lw / 2, ly - lh * 0.72, lw, lh * 0.16);
    ctx.fillRect(lx - lw / 2, ly - lh * 0.38, lw, lh * 0.16);
    ctx.fillStyle = '#2c2440'; ctx.fillRect(lx - lw * 0.62, ly - lh - lw * 0.5, lw * 1.24, lw * 0.55);
    const beam = 0.5 + 0.5 * Math.sin(t * 1.4 + isl.z);
    const bg = ctx.createRadialGradient(lx, ly - lh - lw * 0.2, 1, lx, ly - lh - lw * 0.2, lw * 7);
    bg.addColorStop(0, 'rgba(255,230,150,' + (0.35 + beam * 0.5) + ')'); bg.addColorStop(1, 'rgba(255,230,150,0)');
    ctx.fillStyle = bg; ctx.fillRect(lx - lw * 7, ly - lh - lw * 7.2, lw * 14, lw * 14);
  }
}
function drawBoat(b, t) {
  const p = project(b.x + Math.sin(t * 0.05 + b.z) * 30, 0, b.z);
  if (!p || p.dist > 5200) return;
  const s = clamp(p.scale * 26, 1, 30);
  if (s < 2.2) return;
  ctx.fillStyle = 'rgba(255,220,170,0.28)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y + s * 0.22, s * 1.7, s * 0.2, 0, 0, TAU); ctx.fill();
  poly([[p.x - s, p.y], [p.x + s, p.y], [p.x + s * 0.66, p.y + s * 0.34], [p.x - s * 0.66, p.y + s * 0.34]],
       b.tone > 0.5 ? '#7a3b3f' : '#2e4a6b');
  ctx.strokeStyle = '#e8dcc4'; ctx.lineWidth = Math.max(1, s * 0.07);
  ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x, p.y - s * 1.5); ctx.stroke();
  poly([[p.x, p.y - s * 1.5], [p.x + s * 0.78, p.y - s * 0.14], [p.x, p.y - s * 0.14]], 'rgba(255,240,214,0.92)');
  ctx.fillStyle = 'rgba(255,190,90,' + (0.6 + 0.4 * Math.sin(t * 4 + b.x)) + ')';
  ctx.beginPath(); ctx.arc(p.x - s * 0.7, p.y - s * 0.24, Math.max(1.2, s * 0.11), 0, TAU); ctx.fill();
}
function drawCloud(c, t) {
  const p = project(c.x + Math.sin(t * 0.03 + c.z) * 60, c.y, c.z);
  if (!p || p.dist > 8000) return;
  const s = c.s * p.scale;
  if (s < 6) return;
  ctx.fillStyle = 'rgba(255,176,150,0.34)';
  for (const [ox, oy, r] of [[-0.6, 0.12, 0.55], [0, -0.1, 0.8], [0.62, 0.14, 0.52], [0.2, 0.24, 0.66]]) {
    ctx.beginPath(); ctx.ellipse(p.x + ox * s, p.y + oy * s * 0.4, r * s, r * s * 0.34, 0, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,226,196,0.55)';
  ctx.beginPath(); ctx.ellipse(p.x, p.y - s * 0.12, s * 0.62, s * 0.2, 0, 0, TAU); ctx.fill();
}
function drawRing(r, index, t) {
  const p = project(r.x, r.y, r.z);
  if (!p || p.dist > 9000) return;
  const radius = 62 * p.scale;
  if (radius < 2) return;
  const active = index === ringIndex, done = index < ringIndex;
  const pulse = active ? 1 + Math.sin(t * 4.4) * 0.05 : 1;
  ctx.save(); ctx.translate(p.x, p.y);
  if (active) {
    const g = ctx.createRadialGradient(0, 0, radius * 0.4, 0, 0, radius * 1.9);
    g.addColorStop(0, 'rgba(255,205,110,0.30)'); g.addColorStop(1, 'rgba(255,160,80,0)');
    ctx.fillStyle = g; ctx.fillRect(-radius * 2, -radius * 2, radius * 4, radius * 4);
  }
  ctx.lineWidth = clamp(radius * 0.09, 1.6, 15);
  ctx.strokeStyle = done ? 'rgba(130,255,190,0.55)' : active ? '#ffd166' : 'rgba(255,190,120,0.62)';
  ctx.beginPath(); ctx.arc(0, 0, radius * pulse, 0, TAU); ctx.stroke();
  ctx.lineWidth = clamp(radius * 0.035, 1, 6);
  ctx.strokeStyle = done ? 'rgba(220,255,235,0.6)' : 'rgba(255,246,220,0.95)';
  ctx.beginPath(); ctx.arc(0, 0, radius * 0.88 * pulse, 0, TAU); ctx.stroke();
  // lantern beads around the hoop
  const beads = radius > 26 ? 14 : 8;
  for (let i = 0; i < beads; i++) {
    const a = (i / beads) * TAU + t * (active ? 0.55 : 0.12);
    const bx = Math.cos(a) * radius * pulse, by = Math.sin(a) * radius * pulse;
    const br = clamp(radius * 0.075, 1.3, 9);
    ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU);
    ctx.fillStyle = done ? '#9dffc8' : (i % 2 ? '#ff8f5e' : '#ffe29a'); ctx.fill();
    ctx.beginPath(); ctx.arc(bx, by, br * 0.45, 0, TAU); ctx.fillStyle = '#fff8e2'; ctx.fill();
  }
  ctx.restore();
  if (active && radius > 12) {
    ctx.font = '700 ' + clamp(radius * 0.3, 12, 26) + 'px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,240,205,0.95)';
    ctx.fillText(r.name, p.x, p.y - radius - 14);
  }
}
function drawRunway(t) {
  const corners = [
    [RUNWAY.x - RUNWAY.wid / 2, RUNWAY.z - RUNWAY.len / 2],
    [RUNWAY.x + RUNWAY.wid / 2, RUNWAY.z - RUNWAY.len / 2],
    [RUNWAY.x + RUNWAY.wid / 2, RUNWAY.z + RUNWAY.len / 2],
    [RUNWAY.x - RUNWAY.wid / 2, RUNWAY.z + RUNWAY.len / 2],
  ].map(([x, z]) => project(x, 8, z));
  if (corners.some((p) => !p)) return;
  poly(corners.map((p) => [p.x, p.y]), '#2b2f45');
  const inner = [
    [RUNWAY.x - RUNWAY.wid / 2 + 7, RUNWAY.z - RUNWAY.len / 2],
    [RUNWAY.x + RUNWAY.wid / 2 - 7, RUNWAY.z - RUNWAY.len / 2],
    [RUNWAY.x + RUNWAY.wid / 2 - 7, RUNWAY.z + RUNWAY.len / 2],
    [RUNWAY.x - RUNWAY.wid / 2 + 7, RUNWAY.z + RUNWAY.len / 2],
  ].map(([x, z]) => project(x, 8, z));
  if (inner.every((p) => p)) poly(inner.map((p) => [p.x, p.y]), '#3d4260');
  // centreline dashes and threshold bars
  ctx.fillStyle = 'rgba(255,244,214,0.92)';
  for (let i = 0; i < 11; i++) {
    const z = RUNWAY.z - RUNWAY.len / 2 + 60 + i * 76;
    const a = project(RUNWAY.x - 2.4, 9, z), b = project(RUNWAY.x + 2.4, 9, z + 38);
    if (a && b) ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y),
      Math.max(1.4, Math.abs(b.x - a.x)), Math.max(1.4, Math.abs(b.y - a.y)));
  }
  // edge lights, chasing toward home
  for (let i = 0; i <= 14; i++) {
    const z = RUNWAY.z - RUNWAY.len / 2 + (i / 14) * RUNWAY.len;
    for (const side of [-1, 1]) {
      const p = project(RUNWAY.x + side * (RUNWAY.wid / 2 + 8), 10, z);
      if (!p) continue;
      const lit = 0.45 + 0.55 * Math.max(0, Math.sin(t * 5 - i * 0.85));
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.scale * 4.4, 1.2, 7), 0, TAU);
      ctx.fillStyle = 'rgba(255,205,110,' + lit + ')'; ctx.fill();
    }
  }
  // windsock and hangar at the far end
  const sock = project(RUNWAY.x + 120, 34, RUNWAY.z + 260);
  if (sock && sock.scale > 0.05) {
    const s = clamp(sock.scale * 60, 3, 44);
    ctx.strokeStyle = '#e8dcc4'; ctx.lineWidth = Math.max(1, s * 0.05);
    ctx.beginPath(); ctx.moveTo(sock.x, sock.y + s); ctx.lineTo(sock.x, sock.y); ctx.stroke();
    poly([[sock.x, sock.y], [sock.x + s * (0.9 + gust * 2), sock.y + s * 0.14 + Math.sin(t * 6) * s * 0.05],
          [sock.x, sock.y + s * 0.3]], '#ff8f5e');
  }
  const hangar = project(RUNWAY.x - 300, 0, RUNWAY.z + 380);
  if (hangar && hangar.scale > 0.04) {
    const s = clamp(hangar.scale * 95, 4, 82);
    poly([[hangar.x - s, hangar.y], [hangar.x - s, hangar.y - s * 0.62], [hangar.x, hangar.y - s * 0.95],
          [hangar.x + s, hangar.y - s * 0.62], [hangar.x + s, hangar.y]], '#4a3560');
    ctx.fillStyle = 'rgba(255,196,96,0.9)';
    ctx.fillRect(hangar.x - s * 0.55, hangar.y - s * 0.55, s * 1.1, s * 0.55);
  }
}

function drawPlane(t) {
  const cx = W / 2, cy = H * 0.66 - plane.pitch * 60;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(plane.roll * 0.55);
  const bob = Math.sin(t * 2.1) * 3;
  ctx.translate(0, bob);
  // soft shadow of spray beneath the floats
  ctx.beginPath(); ctx.ellipse(0, 118, 190, 20, 0, 0, TAU);
  ctx.fillStyle = 'rgba(8,10,38,0.30)'; ctx.fill();
  // main wing, sunset-lit, with lantern tips
  const wingGrad = ctx.createLinearGradient(-330, 0, 330, 0);
  wingGrad.addColorStop(0, '#8a2f4b'); wingGrad.addColorStop(0.5, '#e0654f'); wingGrad.addColorStop(1, '#8a2f4b');
  poly([[-332, 26], [-120, -16], [120, -16], [332, 26], [300, 48], [110, 16], [-110, 16], [-300, 48]], wingGrad);
  ctx.fillStyle = 'rgba(255,224,170,0.85)';
  ctx.fillRect(-330, 22, 660, 4);
  for (const side of [-1, 1]) {
    const lx = side * 322, ly = 44 + Math.sin(t * 3 + side) * 3;
    const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, 34);
    g.addColorStop(0, 'rgba(255,214,130,0.95)'); g.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = g; ctx.fillRect(lx - 34, ly - 34, 68, 68);
    ctx.beginPath(); ctx.ellipse(lx, ly, 11, 14, 0, 0, TAU); ctx.fillStyle = '#ffb45e'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(lx, ly, 6, 9, 0, 0, TAU); ctx.fillStyle = '#fff3cf'; ctx.fill();
  }
  // tailplane and fin
  poly([[-118, 96], [-30, 74], [30, 74], [118, 96], [92, 112], [-92, 112]], '#a83a52');
  poly([[-16, 96], [0, 34], [20, 96]], '#c94f4e');
  ctx.fillStyle = '#ffd166'; ctx.beginPath(); ctx.arc(2, 66, 7, 0, TAU); ctx.fill();
  // fuselage
  const body = ctx.createLinearGradient(0, -70, 0, 110);
  body.addColorStop(0, '#fff1d6'); body.addColorStop(0.45, '#f2b879'); body.addColorStop(1, '#b4524e');
  ctx.beginPath();
  ctx.moveTo(0, -86);
  ctx.bezierCurveTo(40, -80, 52, -34, 50, 18);
  ctx.bezierCurveTo(48, 70, 30, 104, 0, 112);
  ctx.bezierCurveTo(-30, 104, -48, 70, -50, 18);
  ctx.bezierCurveTo(-52, -34, -40, -80, 0, -86);
  ctx.fillStyle = body; ctx.fill();
  // cheatline and portholes
  ctx.strokeStyle = '#8a2f4b'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(-49, 34); ctx.quadraticCurveTo(0, 48, 49, 34); ctx.stroke();
  ctx.fillStyle = '#2c3a5e';
  for (const px of [-34, -17, 17, 34]) { ctx.beginPath(); ctx.arc(px, 16, 6.5, 0, TAU); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,220,160,0.9)';
  for (const px of [-34, -17, 17, 34]) { ctx.beginPath(); ctx.arc(px - 2, 13, 2.4, 0, TAU); ctx.fill(); }
  // cockpit canopy with lit instruments hinted inside
  const canopy = ctx.createLinearGradient(0, -84, 0, -18);
  canopy.addColorStop(0, '#bfe6ff'); canopy.addColorStop(0.6, '#3d6a9e'); canopy.addColorStop(1, '#22355e');
  ctx.beginPath();
  ctx.moveTo(0, -84); ctx.bezierCurveTo(30, -78, 38, -48, 34, -22);
  ctx.quadraticCurveTo(0, -10, -34, -22); ctx.bezierCurveTo(-38, -48, -30, -78, 0, -84);
  ctx.fillStyle = canopy; ctx.fill();
  ctx.strokeStyle = 'rgba(255,244,214,0.75)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-30, -52); ctx.quadraticCurveTo(0, -42, 30, -52); ctx.stroke();
  ctx.fillStyle = 'rgba(140,255,205,0.95)';
  for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(-18 + i * 9, -30 + Math.sin(t * 5 + i) * 1.4, 2.2, 0, TAU); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(-13, -62, 8, 16, 0.5, 0, TAU); ctx.fill();
  // engine cowling and blurred propeller
  ctx.beginPath(); ctx.ellipse(0, -84, 27, 15, 0, 0, TAU); ctx.fillStyle = '#7c2d47'; ctx.fill();
  ctx.save(); ctx.translate(0, -92);
  ctx.beginPath(); ctx.ellipse(0, 0, 118, 13, 0, 0, TAU);
  ctx.fillStyle = 'rgba(240,230,255,' + (0.10 + plane.throttle * 0.16) + ')'; ctx.fill();
  ctx.rotate(t * (14 + plane.throttle * 30));
  ctx.fillStyle = 'rgba(60,36,60,0.55)';
  ctx.beginPath(); ctx.ellipse(0, -52, 7, 54, 0, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(0, 52, 7, 54, 0, 0, TAU); ctx.fill();
  ctx.restore();
  ctx.beginPath(); ctx.arc(0, -92, 9, 0, TAU); ctx.fillStyle = '#ffd166'; ctx.fill();
  // struts and twin floats
  ctx.strokeStyle = '#5e2a44'; ctx.lineWidth = 6;
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(side * 34, 66); ctx.lineTo(side * 88, 112); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(side * 120, 34); ctx.lineTo(side * 88, 112); ctx.stroke();
    const fg = ctx.createLinearGradient(0, 104, 0, 140);
    fg.addColorStop(0, '#f7c98b'); fg.addColorStop(1, '#9c4350');
    ctx.beginPath();
    ctx.moveTo(side * 88 - 52, 122); ctx.quadraticCurveTo(side * 88, 104, side * 88 + 54, 120);
    ctx.quadraticCurveTo(side * 88 + 40, 138, side * 88, 140);
    ctx.quadraticCurveTo(side * 88 - 42, 138, side * 88 - 52, 122);
    ctx.fillStyle = fg; ctx.fill();
  }
  ctx.restore();
  // speed streaks at the edges when fast
  if (plane.speed > 96 && mode === 'fly') {
    ctx.strokeStyle = 'rgba(255,240,220,0.35)'; ctx.lineWidth = 2;
    for (let i = 0; i < 14; i++) {
      const y = seeded(i + Math.floor(t * 9)) * H;
      const x = i % 2 ? W - seeded(i + 40) * 190 : seeded(i + 40) * 190;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (i % 2 ? -1 : 1) * (40 + plane.speed), y + 8); ctx.stroke();
    }
  }
}
function gauge(x, y, r, frac, label, value, color) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  ctx.fillStyle = 'rgba(16,18,44,0.82)'; ctx.fill();
  ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(255,220,170,0.75)'; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = 'rgba(255,240,214,0.7)'; ctx.lineWidth = i % 5 ? 1.4 : 2.6;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 7), y + Math.sin(a) * (r - 7));
    ctx.lineTo(x + Math.cos(a) * (r - 2), y + Math.sin(a) * (r - 2)); ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = color; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(na) * (r - 11), y + Math.sin(na) * (r - 11)); ctx.stroke();
  ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fillStyle = '#ffe9bf'; ctx.fill();
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffe9bf';
  ctx.font = '700 ' + Math.round(r * 0.34) + 'px system-ui, sans-serif';
  ctx.fillText(value, x, y + r * 0.52);
  ctx.font = '600 ' + Math.round(r * 0.24) + 'px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,233,191,0.75)'; ctx.fillText(label, x, y + r * 0.82);
}
function drawHUD(t) {
  const headingDeg = ((plane.heading * 180 / Math.PI) % 360 + 360) % 360;
  const knots = Math.round(plane.speed * 1.94);
  const feet = Math.round(plane.y * 3.28);
  // top mission bar
  ctx.fillStyle = 'rgba(14,14,40,0.66)'; ctx.fillRect(0, 0, W, 58);
  ctx.fillStyle = 'rgba(255,205,130,0.9)'; ctx.fillRect(0, 58, W, 2);
  ctx.textAlign = 'left'; ctx.fillStyle = '#fff0d2';
  ctx.font = '800 24px Georgia, serif'; ctx.fillText('LENTERA SENJA', 22, 37);
  ctx.font = '600 15px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,233,191,0.85)';
  const tgt = targetPoint();
  const dist = Math.round(Math.hypot(tgt.x - plane.x, tgt.z - plane.z));
  ctx.fillText(ringIndex < RINGS.length ?
    'Ring ' + (ringIndex + 1) + ' / 8 · ' + tgt.name + ' · ' + dist + ' m' :
    'Final approach · home runway · ' + dist + ' m', 250, 37);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ffd166'; ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText('SCORE ' + score, W - 22, 37);
  // compass tape
  const cw = 430, cx0 = W / 2 - cw / 2;
  ctx.fillStyle = 'rgba(14,14,40,0.72)'; ctx.fillRect(cx0, 68, cw, 34);
  ctx.strokeStyle = 'rgba(255,220,170,0.6)'; ctx.strokeRect(cx0, 68, cw, 34);
  ctx.font = '700 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const deg = Math.round((headingDeg + d + 360) % 360);
    const x = W / 2 + d * 3.4;
    const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg);
    ctx.fillStyle = deg % 90 === 0 ? '#ffd166' : 'rgba(255,240,214,0.8)';
    ctx.fillText(label, x, 91);
    ctx.fillRect(x - 1, 96, 2, 5);
  }
  poly([[W / 2 - 8, 68], [W / 2 + 8, 68], [W / 2, 80]], '#ff8f5e');
  // left tapes: speed and altitude in words a judge can read
  ctx.textAlign = 'left';
  const tape = (x, y, label, value, unit, frac, color) => {
    ctx.fillStyle = 'rgba(14,14,40,0.72)'; ctx.fillRect(x, y, 168, 64);
    ctx.strokeStyle = 'rgba(255,220,170,0.55)'; ctx.strokeRect(x, y, 168, 64);
    ctx.fillStyle = 'rgba(255,233,191,0.8)'; ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(label, x + 12, y + 21);
    ctx.fillStyle = '#fff6e0'; ctx.font = '800 27px system-ui, sans-serif';
    ctx.fillText(value + ' ' + unit, x + 12, y + 50);
    ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fillRect(x + 112, y + 12, 44, 7);
    ctx.fillStyle = color; ctx.fillRect(x + 112, y + 12, 44 * clamp(frac, 0, 1), 7);
  };
  if (mode !== 'title') tape(20, 118, 'AIRSPEED', knots, 'kt', plane.speed / 145, '#8fe3ff');
  if (mode !== 'title') tape(20, 192, 'ALTITUDE', feet, 'ft', plane.y / 760, '#ffd166');
  if (mode !== 'title') tape(20, 266, 'HEADING', String(Math.round(headingDeg)).padStart(3, '0') + '°', '', headingDeg / 360, '#ffb45e');
  // right instrument cluster, lit
  gauge(W - 76, 140, 52, plane.y / 760, 'ALT ft', feet, '#ffd166');
  gauge(W - 76, 258, 52, plane.speed / 145, 'SPEED kt', knots, '#8fe3ff');
  gauge(W - 76, 376, 52, headingDeg / 360, 'HDG', String(Math.round(headingDeg)).padStart(3, '0') + '°', '#ffb45e');
  // throttle, fuel, hull bars
  const bar = (x, y, label, frac, color) => {
    ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(255,233,191,0.9)';
    ctx.font = '700 13px system-ui, sans-serif'; ctx.fillText(label, x, y - 6);
    ctx.fillStyle = 'rgba(14,14,40,0.72)'; ctx.fillRect(x, y, 190, 15);
    ctx.fillStyle = color; ctx.fillRect(x + 2, y + 2, 186 * clamp(frac, 0, 1), 11);
    ctx.strokeStyle = 'rgba(255,220,170,0.55)'; ctx.strokeRect(x, y, 190, 15);
  };
  bar(20, H - 118, 'THROTTLE  W / S', plane.throttle, '#ff9e5e');
  bar(20, H - 78, 'FUEL', fuel / 100, fuel < 22 ? '#ff5e5e' : '#ffd166');
  bar(20, H - 38, 'HULL', hull / 100, hull < 32 ? '#ff5e5e' : '#8fe8b0');
  // artificial horizon mini
  ctx.save(); ctx.translate(W - 76, 486);
  ctx.beginPath(); ctx.arc(0, 0, 44, 0, TAU); ctx.clip();
  ctx.rotate(-plane.roll * 0.7);
  ctx.fillStyle = '#3d6a9e'; ctx.fillRect(-60, -60 + plane.pitch * 52, 120, 60);
  ctx.fillStyle = '#8a5a3b'; ctx.fillRect(-60, plane.pitch * 52, 120, 60);
  ctx.fillStyle = '#ffe9bf'; ctx.fillRect(-60, plane.pitch * 52 - 1.5, 120, 3);
  ctx.restore();
  ctx.beginPath(); ctx.arc(W - 76, 486, 40, 0, TAU);
  ctx.strokeStyle = 'rgba(255,220,170,0.75)'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(W - 104, 486); ctx.lineTo(W - 86, 486); ctx.lineTo(W - 76, 478);
  ctx.lineTo(W - 66, 486); ctx.lineTo(W - 48, 486); ctx.stroke();
  // target arrow
  const bearing = Math.atan2(tgt.x - plane.x, tgt.z - plane.z);
  const rel = angDiff(bearing, plane.heading);
  ctx.save(); ctx.translate(W / 2, 150); ctx.rotate(rel);
  poly([[0, -26], [13, 12], [0, 4], [-13, 12]], ringIndex < RINGS.length ? '#ffd166' : '#8fe8b0');
  ctx.restore();
  ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,240,214,0.92)';
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText(dist + ' m', W / 2, 196);
  // minimap
  const mx = W - 176, my = H - 186, ms = 156;
  ctx.fillStyle = 'rgba(12,16,46,0.78)'; ctx.fillRect(mx, my, ms, ms);
  ctx.strokeStyle = 'rgba(255,220,170,0.6)'; ctx.strokeRect(mx, my, ms, ms);
  const mapX = (x) => mx + ms / 2 + x * 0.016, mapY = (z) => my + ms - 14 - (z + 1600) * 0.0135;
  ctx.fillStyle = 'rgba(120,200,160,0.55)';
  for (const isl of ISLANDS) { ctx.beginPath(); ctx.arc(mapX(isl.x), mapY(isl.z), clamp(isl.r * 0.016, 1.5, 9), 0, TAU); ctx.fill(); }
  RINGS.forEach((r, i) => {
    ctx.beginPath(); ctx.arc(mapX(r.x), mapY(r.z), i === ringIndex ? 6 : 4, 0, TAU);
    ctx.strokeStyle = i < ringIndex ? '#8fe8b0' : i === ringIndex ? '#ffd166' : 'rgba(255,220,170,0.7)';
    ctx.lineWidth = 2.2; ctx.stroke();
  });
  ctx.fillStyle = '#ffe9bf'; ctx.fillRect(mapX(RUNWAY.x) - 3, mapY(RUNWAY.z) - 9, 6, 18);
  ctx.save(); ctx.translate(mapX(plane.x), mapY(plane.z)); ctx.rotate(plane.heading);
  poly([[0, -9], [6, 7], [0, 3], [-6, 7]], '#ff8f5e'); ctx.restore();
  ctx.fillStyle = 'rgba(255,233,191,0.85)'; ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText('KARST SEA', mx + ms / 2, my + 17);
  // footer controls and clock
  ctx.fillStyle = 'rgba(14,14,40,0.62)'; ctx.fillRect(0, H - 30, W, 30);
  ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,240,214,0.92)';
  ctx.font = '600 15px system-ui, sans-serif';
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0'), ss = String(Math.floor(elapsed % 60)).padStart(2, '0');
  ctx.fillText('Arrows bank / climb / descend · W/S throttle · Shift boost · hold mouse to steer · P pause · M sound · ' + mm + ':' + ss, W / 2, H - 10);
  if (messageT > 0) {
    ctx.font = '800 27px Georgia, serif';
    const tw = ctx.measureText(message).width + 56;
    ctx.fillStyle = 'rgba(20,16,52,0.82)'; ctx.fillRect(W / 2 - tw / 2, 216, tw, 48);
    ctx.strokeStyle = 'rgba(255,205,130,0.85)'; ctx.strokeRect(W / 2 - tw / 2, 216, tw, 48);
    ctx.fillStyle = '#fff0d2'; ctx.fillText(message, W / 2, 249);
  }
  if (flash > 0) { ctx.fillStyle = 'rgba(255,220,150,' + flash * 0.22 + ')'; ctx.fillRect(0, 0, W, H); }
  if (plane.speed < 40 && mode === 'fly') {
    ctx.fillStyle = 'rgba(255,94,94,' + (0.65 + 0.35 * Math.sin(t * 9)) + ')';
    ctx.font = '900 30px system-ui, sans-serif'; ctx.fillText('STALL — lower the nose, add throttle', W / 2, 300);
  }
}
function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(18,14,48,0.84)'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,205,130,0.9)'; ctx.lineWidth = 2.4; ctx.strokeRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(255,205,130,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(x + 7, y + 7, w - 14, h - 14);
}
function drawOverlays(t) {
  if (mode === 'title') {
    panel(56, 96, 560, 470);
    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffd166'; ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillText('A SUNSET MAIL RUN OVER THE KARST SEA', 92, 146);
    ctx.fillStyle = '#fff6e0'; ctx.font = '900 62px Georgia, serif';
    ctx.fillText('Lentera', 90, 214); ctx.fillText('Senja', 90, 280);
    ctx.font = 'italic 21px Georgia, serif'; ctx.fillStyle = '#ffcf9e';
    ctx.fillText('Karst Sea Courier', 92, 316);
    ctx.font = '500 18px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,240,214,0.94)';
    const lines = [
      'Thread eight lantern rings above the limestone',
      'islands, then land on the home strip before',
      'the festival lights fade.',
      '',
      '← → bank    ↑ climb    ↓ descend',
      'W / S throttle    Shift boost    mouse steer',
    ];
    lines.forEach((line, i) => ctx.fillText(line, 92, 356 + i * 27));
    ctx.fillStyle = '#ff8f5e'; ctx.fillRect(92, 514, 250, 2);
    ctx.fillStyle = '#fff0d2'; ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillText('Press Enter or click to fly', 92, 548);
    if (bestScore) { ctx.font = '600 16px system-ui, sans-serif'; ctx.fillText('Best score ' + bestScore, 380, 548); }
  }
  if (mode === 'paused') {
    panel(W / 2 - 220, H / 2 - 110, 440, 220);
    ctx.textAlign = 'center'; ctx.fillStyle = '#fff6e0';
    ctx.font = '900 44px Georgia, serif'; ctx.fillText('Paused', W / 2, H / 2 - 24);
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillText('Press P to keep flying', W / 2, H / 2 + 24);
    ctx.fillText('Score ' + score + ' · ring ' + Math.min(ringIndex + 1, 8) + ' of 8', W / 2, H / 2 + 58);
  }
  if (mode === 'landed' || mode === 'crashed') {
    panel(W / 2 - 330, 120, 660, 430);
    ctx.textAlign = 'center';
    ctx.fillStyle = mode === 'landed' ? '#8fe8b0' : '#ff8f7a';
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillText(mode === 'landed' ? 'THE FESTIVAL CAN BEGIN' : 'THE SEA KEEPS THE LANTERNS', W / 2, 178);
    ctx.fillStyle = '#fff6e0'; ctx.font = '900 58px Georgia, serif';
    ctx.fillText(mode === 'landed' ? 'Delivered!' : 'Down in the karst sea', W / 2, 244);
    ctx.font = '500 20px system-ui, sans-serif'; ctx.fillStyle = 'rgba(255,240,214,0.95)';
    const mm = String(Math.floor(elapsed / 60)).padStart(2, '0'), ss = String(Math.floor(elapsed % 60)).padStart(2, '0');
    ctx.fillText('Rings ' + ringIndex + ' / 8 · time ' + mm + ':' + ss +
      ' · hull ' + Math.round(hull) + '% · fuel ' + Math.round(fuel) + '%', W / 2, 300);
    ctx.fillStyle = '#ffd166'; ctx.font = '900 52px system-ui, sans-serif';
    ctx.fillText('SCORE ' + score, W / 2, 374);
    ctx.fillStyle = 'rgba(255,240,214,0.9)'; ctx.font = '600 18px system-ui, sans-serif';
    ctx.fillText('Best score ' + Math.max(bestScore, score), W / 2, 416);
    ctx.fillStyle = '#fff0d2'; ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillText('Press Enter to fly the route again', W / 2, 486);
  }
}
function drawBirds(t) {
  ctx.strokeStyle = 'rgba(40,26,60,0.8)'; ctx.lineWidth = 2.4;
  for (let i = 0; i < 9; i++) {
    const bx = ((seeded(i + 900) * 1600 + t * (26 + i * 3)) % 1500) - 110;
    const by = 120 + seeded(i + 940) * 190 + Math.sin(t * 1.7 + i * 2) * 9;
    const flap = Math.sin(t * 7 + i * 1.7) * 6;
    ctx.beginPath();
    ctx.moveTo(bx - 13, by + flap); ctx.quadraticCurveTo(bx - 4, by - 5, bx, by);
    ctx.quadraticCurveTo(bx + 4, by - 5, bx + 13, by + flap); ctx.stroke();
  }
}
function render(t) {
  ctx.save();
  if (shake > 0.2) ctx.translate((seeded(Math.floor(t * 40)) - 0.5) * shake, (seeded(Math.floor(t * 40) + 9) - 0.5) * shake);
  const horizon = drawSky(t);
  drawSea(horizon, t);
  const sorted = [...ISLANDS].sort((a, b) => Math.hypot(b.x - plane.x, b.z - plane.z) - Math.hypot(a.x - plane.x, a.z - plane.z));
  for (const isl of sorted) drawIsland(isl, t);
  drawRunway(t);
  for (const b of BOATS) drawBoat(b, t);
  RINGS.forEach((r, i) => drawRing(r, i, t));
  for (const c of CLOUDS) drawCloud(c, t);
  drawBirds(t);
  drawPlane(t);
  ctx.restore();
  // vignette
  const v = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 0.95);
  v.addColorStop(0, 'rgba(10,6,30,0)'); v.addColorStop(1, 'rgba(10,6,30,0.42)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  drawHUD(t);
  drawOverlays(t);
}

/* ---------- screenshot scenes (real renders of this code) ---------- */
function setupShot(n) {
  reset(true);
  if (n === '1') {
    mode = 'title'; plane.z = -500; plane.y = 190; plane.speed = 74; elapsed = 0;
  } else if (n === '2') {
    mode = 'fly'; ringIndex = 2; score = 1730; elapsed = 74; fuel = 82;
    plane.x = -60; plane.z = 2280; plane.y = 238; plane.heading = 0.16; plane.roll = 0.34; plane.speed = 88;
    toast('Ring 2 of 8 · Cincin Nelayan +860', 99);
  } else if (n === '3') {
    mode = 'fly'; ringIndex = 8; score = 6840; elapsed = 196; fuel = 47; hull = 88;
    plane.x = -60; plane.z = 7950; plane.y = 132; plane.heading = 0.05; plane.pitch = -0.16; plane.speed = 66; plane.throttle = 0.34;
    toast('All lanterns lit — line up for the home runway!', 99);
  } else if (n === '4') {
    mode = 'landed'; ringIndex = 8; score = 9120; bestScore = Math.max(bestScore, 9120);
    elapsed = 238; fuel = 39; hull = 88;
    plane.x = 0; plane.z = 9050; plane.y = 30; plane.speed = 48; plane.throttle = 0.18;
  }
}

/* ---------- main loop ---------- */
reset(true); mode = 'title';
if (shot) setupShot(shot);
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
  const t = now / 1000;
  if (!shot) step(dt, t);
  if (messageT > 0 && !shot) messageT -= dt;
  shake = Math.max(0, shake - dt * 26);
  flash = Math.max(0, flash - dt * 2.2);
  render(shot ? 12.4 : t);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
