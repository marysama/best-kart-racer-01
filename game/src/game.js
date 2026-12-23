// Lentera Dermaga GP — an original night-market harbour kart racer.
// One dense screen: a lantern-lit dock circuit wraps a pasar malam (night
// market) of striped stalls, string lights, boats and crates. Eight karts,
// three laps, item crates (rocket boost / bubble shield / sambal slick),
// hop-drift with a charged mini-boost, live positions and a minimap.
// Static files only, no network, every pixel and sound drawn/synthesised.
import { Juice, clamp, lerp } from './juice.js';
import { Sfx } from './audio.js';

const W = 1280, H = 720, ROAD = 118, LAPS = 3;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const juice = new Juice();
const sfx = new Sfx();
addEventListener('error', e => { document.title = 'ERR ' + e.message; });
const params = new URLSearchParams(location.search);
const SHOT = Number(params.get('shot') || 0);

// Deterministic RNG so staged screenshots and the self-test are stable.
let seed = 20261223;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;

// ---- Track: closed Catmull-Rom centreline, sampled once -------------------
const CTRL = [
  [640, 138], [878, 118], [1078, 198], [1122, 362], [982, 472], [1012, 584],
  [822, 642], [602, 558], [432, 632], [242, 602], [152, 472], [262, 372],
  [172, 252], [332, 150], [502, 212],
];
const SAMPLES = [];
{
  const n = CTRL.length, per = 44;
  for (let i = 0; i < n; i++) {
    const p0 = CTRL[(i - 1 + n) % n], p1 = CTRL[i], p2 = CTRL[(i + 1) % n], p3 = CTRL[(i + 2) % n];
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t;
      SAMPLES.push({
        x: 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        y: 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      });
    }
  }
}
const N = SAMPLES.length;
for (let i = 0; i < N; i++) {
  const a = SAMPLES[i], b = SAMPLES[(i + 1) % N];
  a.ang = Math.atan2(b.y - a.y, b.x - a.x);
  a.nx = -Math.sin(a.ang); a.ny = Math.cos(a.ang);
}
const at = (idx, lane = 0) => {
  const s = SAMPLES[(((Math.round(idx) % N) + N) % N)];
  return { x: s.x + s.nx * lane, y: s.y + s.ny * lane, ang: s.ang };
};
function nearestIdx(x, y, hint) {
  let best = hint, bd = 1e12;
  for (let d = -70; d <= 70; d++) {
    const i = (((hint + d) % N) + N) % N, s = SAMPLES[i];
    const dd = (s.x - x) ** 2 + (s.y - y) ** 2;
    if (dd < bd) { bd = dd; best = i; }
  }
  return { idx: best, dist: Math.sqrt(bd) };
}

// ---- Racers ----------------------------------------------------------------
const DRIVERS = [
  { name: 'YOU', color: '#ffd166', dark: '#c98f1b', helmet: '#fff3d6' },
  { name: 'Sinta', color: '#ef476f', dark: '#b51e4b', helmet: '#ffe0ea' },
  { name: 'Bimo', color: '#06d6a0', dark: '#048a68', helmet: '#d8fff3' },
  { name: 'Laras', color: '#4cc9f0', dark: '#1d7fa8', helmet: '#e2f6ff' },
  { name: 'Dimas', color: '#f78c6b', dark: '#c6532f', helmet: '#ffe9df' },
  { name: 'Putri', color: '#c77dff', dark: '#8a3fd1', helmet: '#f3e4ff' },
  { name: 'Arka', color: '#90e06a', dark: '#5aa33c', helmet: '#eefce2' },
  { name: 'Nia', color: '#ff8fab', dark: '#d14d74', helmet: '#ffe6ee' },
];
const ITEMS = [
  { id: 'boost', label: 'ROCKET BOOST', icon: '▲', color: '#ffb703' },
  { id: 'shield', label: 'BUBBLE SHIELD', icon: '●', color: '#4cc9f0' },
  { id: 'slick', label: 'SAMBAL SLICK', icon: '◆', color: '#ef476f' },
];
let karts = [], crates = [], slicks = [];
let state = 'title';           // title | countdown | race | finished
let countdown = 0, raceTime = 0, finishOrder = [], banner = null, bannerT = 0;
let lastBeep = 9, confettiT = 0, hitStop = 0;

function makeKart(i, gridPos) {
  const row = (gridPos / 2) | 0, lane = gridPos % 2 === 0 ? -27 : 27;
  const back = 26 + row * 30;
  const p = at(-back, lane);
  return {
    i, ...DRIVERS[i], x: p.x, y: p.y, ang: p.ang, vx: 0, vy: 0,
    idx: ((-back % N) + N) % N, total: -back, lane, skill: 0.9 + rnd() * 0.16,
    item: null, roulette: 0, shield: 0, boost: 0, spin: 0, drift: 0, driftCharge: 0,
    squash: 0, finished: false, finishTime: 0, aiItemT: 2 + rnd() * 5, wob: rnd() * 6.28,
  };
}
function resetRace() {
  seed = 20261223;
  const order = [3, 1, 0, 2, 5, 4, 7, 6]; // player starts 3rd on the grid
  karts = order.map((driver, pos) => makeKart(driver, pos));
  slicks = []; finishOrder = []; raceTime = 0; banner = null; hitStop = 0;
  crates = [];
  for (const idx of [70, 150, 235, 320, 405, 490, 575]) {
    for (const lane of [-30, 0, 30]) crates.push({ idx, lane, ...at(idx, lane), active: true, respawn: 0, bob: rnd() * 6.28 });
  }
}
const player = () => karts.find(k => k.i === 0);
const speedOf = k => Math.hypot(k.vx, k.vy);
const lapOf = k => clamp(Math.floor(k.total / N) + 1, 1, LAPS);
function standings() {
  return [...karts].sort((a, b) =>
    (b.finished - a.finished) || (a.finished ? a.finishTime - b.finishTime : b.total - a.total));
}
const positionOf = k => standings().indexOf(k) + 1;

// ---- Input ------------------------------------------------------------------
const keys = {};
addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  sfx.ensure(); sfx.engineStart();
  if (e.code === 'KeyM') { sfx.muted = !sfx.muted; juice.popup(640, 120, sfx.muted ? 'SOUND OFF' : 'SOUND ON', '#fff', 22); }
  if (e.code === 'Enter' && state === 'title') startCountdown();
  if (e.code === 'KeyR' && state !== 'title') startCountdown();
  if ((e.code === 'KeyE' || e.code === 'Enter') && state === 'race') useItem(player());
});
addEventListener('keyup', e => { keys[e.code] = false; });
canvas.addEventListener('pointerdown', () => {
  sfx.ensure(); sfx.engineStart();
  if (state === 'title') startCountdown();
  else if (state === 'race') useItem(player());
});
function startCountdown() {
  resetRace(); state = 'countdown'; countdown = 3.6; lastBeep = 9;
}

// ---- Items ------------------------------------------------------------------
function grantItem(k) {
  // Catch-up weighting: racers behind draw stronger items more often.
  const pos = positionOf(k);
  const pool = pos <= 2 ? ['shield', 'slick', 'boost'] : pos <= 5 ? ['boost', 'shield', 'slick', 'boost'] : ['boost', 'boost', 'shield'];
  k.roulette = 0.7; k.pendingItem = pool[(rnd() * pool.length) | 0];
  if (k.i === 0) sfx.pickup();
  juice.burst(k.x, k.y - 14, 12, ['#ffd166', '#fff3d6', '#4cc9f0'], 120, 0.55, 4);
}
function useItem(k) {
  if (!k || !k.item || k.spin > 0 || state !== 'race') return;
  const item = k.item; k.item = null;
  if (item === 'boost') {
    k.boost = Math.max(k.boost, 1.5);
    if (k.i === 0) { sfx.boost(); juice.shake(0.22); juice.popup(k.x, k.y - 34, 'ROCKET BOOST!', '#ffb703', 25); }
  } else if (item === 'shield') {
    k.shield = 9;
    if (k.i === 0) { sfx.shield(); juice.popup(k.x, k.y - 34, 'SHIELD UP', '#4cc9f0', 24); }
  } else if (item === 'slick') {
    const bx = k.x - Math.cos(k.ang) * 30, by = k.y - Math.sin(k.ang) * 30;
    slicks.push({ x: bx, y: by, owner: k.i, age: 0 });
    if (k.i === 0) { sfx.slick(); juice.popup(k.x, k.y - 34, 'SAMBAL DROPPED!', '#ef476f', 23); }
  }
  k.squash = 1;
}

// ---- Simulation --------------------------------------------------------------
function driveKart(k, input, dt) {
  const fwd = { x: Math.cos(k.ang), y: Math.sin(k.ang) };
  const vF = k.vx * fwd.x + k.vy * fwd.y;
  const near = nearestIdx(k.x, k.y, k.idx);
  let dIdx = near.idx - k.idx;
  if (dIdx > N / 2) dIdx -= N; if (dIdx < -N / 2) dIdx += N;
  k.idx = near.idx; k.total += dIdx;
  const offroad = near.dist > ROAD / 2 - 6;

  if (k.spin > 0) {
    k.spin -= dt; k.ang += 11 * dt; k.vx *= (1 - 2.6 * dt); k.vy *= (1 - 2.6 * dt);
  } else {
    const maxSpeed = (offroad ? 118 : 252) * (k.i === 0 ? 1 : k.skill) + (k.boost > 0 ? 138 : 0);
    if (input.gas) { k.vx += fwd.x * 300 * dt; k.vy += fwd.y * 300 * dt; }
    if (input.brake) { k.vx -= fwd.x * (vF > 8 ? 380 : 150) * dt; k.vy -= fwd.y * (vF > 8 ? 380 : 150) * dt; }
    const steerAuthority = clamp(Math.abs(vF) / 130, 0, 1) * (vF < 0 ? -1 : 1);
    const wantDrift = input.drift && Math.abs(input.steer) > 0 && vF > 120;
    if (wantDrift && k.drift === 0) k.drift = Math.sign(input.steer);
    if (!input.drift || vF < 70) {
      if (k.drift !== 0 && k.driftCharge > 0.55) {
        k.boost = Math.max(k.boost, 0.45 + k.driftCharge * 0.55);
        if (k.i === 0) { sfx.boost(); juice.popup(k.x, k.y - 32, 'DRIFT BOOST!', '#06d6a0', 23); juice.shake(0.12); }
      }
      k.drift = 0; k.driftCharge = 0;
    }
    if (k.drift !== 0) {
      k.driftCharge = Math.min(1.4, k.driftCharge + dt);
      k.ang += k.drift * 2.55 * dt * steerAuthority;
      if (k.i === 0 && Math.random() < 0.5) sfx.driftTick();
      juice.smoke(k.x - fwd.x * 16, k.y - fwd.y * 16, 2);
      if (k.driftCharge > 0.55) juice.burst(k.x - fwd.x * 18, k.y - fwd.y * 18, 2, ['#06d6a0', '#ffd166'], 70, 0.35, 3);
    } else {
      k.ang += input.steer * 2.35 * dt * steerAuthority;
    }
    // Grip: kill lateral velocity (less while drifting = the slide).
    const nf = { x: Math.cos(k.ang), y: Math.sin(k.ang) };
    const lat = { x: -nf.y, y: nf.x };
    const vLat = k.vx * lat.x + k.vy * lat.y;
    const grip = k.drift !== 0 ? 2.1 : 9.5;
    k.vx -= lat.x * vLat * Math.min(1, grip * dt);
    k.vy -= lat.y * vLat * Math.min(1, grip * dt);
    const sp = speedOf(k);
    if (sp > maxSpeed) { k.vx *= maxSpeed / sp; k.vy *= maxSpeed / sp; }
  }
  const drag = offroad ? 1.15 : 0.32;
  k.vx *= (1 - drag * dt * (input.gas ? 0.35 : 1));
  k.vy *= (1 - drag * dt * (input.gas ? 0.35 : 1));
  k.x += k.vx * dt; k.y += k.vy * dt;
  k.x = clamp(k.x, 26, W - 26); k.y = clamp(k.y, 26, H - 26);
  k.boost = Math.max(0, k.boost - dt);
  k.shield = Math.max(0, k.shield - dt);
  k.squash = Math.max(0, k.squash - dt * 5);
  if (k.boost > 0) {
    juice.burst(k.x - Math.cos(k.ang) * 20, k.y - Math.sin(k.ang) * 20, 3,
      ['#ffb703', '#fb8500', '#fff3d6'], 60, 0.32, 5);
  }
  if (offroad && speedOf(k) > 60 && Math.random() < 0.6) juice.smoke(k.x, k.y + 8, 1);
  if (k.roulette > 0) {
    k.roulette -= dt;
    if (k.roulette <= 0) { k.item = k.pendingItem; k.squash = 1; }
  }
  if (!k.finished && k.total >= LAPS * N) {
    k.finished = true; k.finishTime = raceTime; finishOrder.push(k);
    if (k.i === 0) finishRace();
  }
}
function aiInput(k, dt) {
  const look = 16 + speedOf(k) * 0.11;
  const laneWander = Math.sin(raceTime * 0.35 + k.wob) * 20;
  const target = at(k.idx + look, clamp(k.lane * 0.55 + laneWander, -38, 38));
  let da = Math.atan2(target.y - k.y, target.x - k.x) - k.ang;
  while (da > Math.PI) da -= Math.PI * 2;
  while (da < -Math.PI) da += Math.PI * 2;
  // Mild rubber-banding keeps the pack honest but beatable.
  const gap = player().total - k.total;
  k.skill = clamp(k.skill + clamp(gap, -160, 160) * 0.000004, 0.86, 1.02);
  k.aiItemT -= dt;
  if (k.item && k.aiItemT <= 0) { useItem(k); k.aiItemT = 3 + rnd() * 6; }
  return {
    gas: Math.abs(da) < 1.25, brake: Math.abs(da) > 1.05 && speedOf(k) > 190,
    steer: clamp(da * 2.4, -1, 1), drift: Math.abs(da) > 0.62 && speedOf(k) > 175,
  };
}
function playerInput() {
  if (SHOT) return aiInput(player(), 1 / 60); // staged shots drive themselves
  return {
    gas: !!(keys.ArrowUp || keys.KeyW),
    brake: !!(keys.ArrowDown || keys.KeyS),
    steer: (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0),
    drift: !!(keys.Space || keys.ShiftLeft || keys.ShiftRight),
  };
}
function collisions(dt) {
  for (let a = 0; a < karts.length; a++) for (let b = a + 1; b < karts.length; b++) {
    const A = karts[a], B = karts[b], dx = B.x - A.x, dy = B.y - A.y;
    const d2 = dx * dx + dy * dy;
    if (d2 < 30 * 30 && d2 > 0.01) {
      const d = Math.sqrt(d2), push = (30 - d) / 2, ux = dx / d, uy = dy / d;
      A.x -= ux * push; A.y -= uy * push; B.x += ux * push; B.y += uy * push;
      const rel = Math.abs((B.vx - A.vx) * ux + (B.vy - A.vy) * uy);
      if (rel > 55) {
        juice.burst((A.x + B.x) / 2, (A.y + B.y) / 2, 8, ['#ffd166', '#ffffff'], 110, 0.35, 3);
        if (A.i === 0 || B.i === 0) { sfx.bump(); juice.shake(0.3); hitStop = 0.05; }
      }
    }
  }
  for (const k of karts) {
    for (const c of crates) {
      if (c.active && !k.item && k.roulette <= 0 && (k.x - c.x) ** 2 + (k.y - c.y) ** 2 < 27 * 27) {
        c.active = false; c.respawn = 6; grantItem(k);
      }
    }
    for (const s of slicks) {
      if (s.age > 0.8 && k.spin <= 0 && (k.x - s.x) ** 2 + (k.y - s.y) ** 2 < 24 * 24) {
        s.age = 999;
        if (k.shield > 0) {
          k.shield = 0;
          juice.burst(k.x, k.y, 16, ['#4cc9f0', '#ffffff'], 150, 0.5, 4);
          if (k.i === 0) { sfx.shield(); juice.popup(k.x, k.y - 34, 'SHIELD SAVED YOU!', '#4cc9f0', 23); }
        } else {
          k.spin = 1.15; k.boost = 0;
          juice.burst(k.x, k.y, 18, ['#ef476f', '#ffd166'], 160, 0.55, 4);
          if (k.i === 0) { sfx.spin(); juice.shake(0.45); juice.popup(k.x, k.y - 36, 'SAMBAL SPIN!', '#ef476f', 26); }
        }
      }
    }
  }
  for (const c of crates) if (!c.active) { c.respawn -= dt; if (c.respawn <= 0) c.active = true; }
  for (const s of slicks) s.age += dt;
  slicks = slicks.filter(s => s.age < 25);
}
let prevLap = 1;
function finishRace() {
  state = 'finished'; confettiT = 0;
  const pos = positionOf(player());
  if (pos === 1) { sfx.fanfare(); juice.confetti(player().x, player().y - 30, 130); }
  else sfx.lap();
}
function update(dt) {
  juice.update(dt);
  if (bannerT > 0) bannerT -= dt;
  if (state === 'countdown') {
    countdown -= dt;
    const c = Math.ceil(countdown);
    if (c !== lastBeep && c >= 0) { lastBeep = c; sfx.beep(c === 0); }
    if (countdown <= 0) { state = 'race'; banner = 'GO!'; bannerT = 0.9; prevLap = 1; }
    return;
  }
  if (state === 'finished') {
    confettiT += dt;
    if (positionOf(player()) === 1 && confettiT < 2.6 && Math.random() < 0.24)
      juice.confetti(200 + Math.random() * 880, 130 + Math.random() * 160, 42);
    for (const k of karts) driveKart(k, aiInput(k, dt), dt * 0.55);
    collisions(dt);
    return;
  }
  if (state !== 'race') return;
  raceTime += dt;
  if (hitStop > 0) { hitStop -= dt; dt *= 0.18; }
  const p = player();
  driveKart(p, playerInput(), dt);
  for (const k of karts) if (k.i !== 0) driveKart(k, aiInput(k, dt), dt);
  collisions(dt);
  const lap = lapOf(p);
  if (lap !== prevLap) {
    prevLap = lap;
    banner = lap === LAPS ? 'FINAL LAP!' : `LAP ${lap}`;
    bannerT = 1.5; sfx.lap();
    juice.popup(p.x, p.y - 44, banner, '#ffd166', 30);
  }
  sfx.engineSet(clamp(speedOf(p) / 390, 0, 1), true);
}

// ---- Static scene (pre-rendered once): water, dock, market, road -----------
const scene = document.createElement('canvas'); scene.width = W; scene.height = H;
function rr(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function stall(c, x, y, w, h, hue, label) {
  c.save(); c.translate(x, y);
  c.fillStyle = 'rgba(0,0,0,0.35)'; rr(c, -w / 2 + 4, -h / 2 + 8, w, h, 8); c.fill();
  c.fillStyle = '#5b3a24'; rr(c, -w / 2, -h / 2, w, h, 8); c.fill();
  c.fillStyle = '#7a4e2d'; rr(c, -w / 2 + 5, -h / 2 + 5, w - 10, h - 10, 6); c.fill();
  // striped awning
  c.save(); rr(c, -w / 2 - 5, -h / 2 - 9, w + 10, 30, 9); c.clip();
  for (let i = 0; i < 9; i++) { c.fillStyle = i % 2 ? '#fff4e0' : hue; c.fillRect(-w / 2 - 5 + i * (w + 10) / 9, -h / 2 - 9, (w + 10) / 9 + 1, 30); }
  c.restore();
  // goods: glowing jars and crates of produce
  const goods = ['#ffb703', '#ef476f', '#06d6a0', '#f78c6b', '#ffd166', '#c77dff'];
  for (let i = 0; i < 14; i++) {
    c.fillStyle = goods[(rnd() * goods.length) | 0];
    c.beginPath(); c.arc(-w / 2 + 14 + rnd() * (w - 28), -h / 2 + 34 + rnd() * (h - 48), 4.5 + rnd() * 3.5, 0, 6.29); c.fill();
  }
  c.font = '900 13px Verdana, DejaVu Sans, sans-serif, sans-serif'; c.textAlign = 'center';
  c.lineWidth = 4; c.strokeStyle = 'rgba(30,16,6,0.85)';
  c.strokeText(label, 0, h / 2 - 7); c.fillStyle = '#ffe9bd'; c.fillText(label, 0, h / 2 - 7);
  c.restore();
}
function lanternString(c, x1, y1, x2, y2, sag, n) {
  c.strokeStyle = 'rgba(20,30,40,0.8)'; c.lineWidth = 2; c.beginPath();
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, x = lerp(x1, x2, t), y = lerp(y1, y2, t) + Math.sin(t * Math.PI) * sag;
    i ? c.lineTo(x, y) : c.moveTo(x, y);
  }
  c.stroke();
  const cols = ['#ffd166', '#ef476f', '#4cc9f0', '#06d6a0', '#f78c6b'];
  for (let i = 1; i < n; i++) {
    const t = i / n, x = lerp(x1, x2, t), y = lerp(y1, y2, t) + Math.sin(t * Math.PI) * sag;
    const col = cols[i % cols.length];
    const g = c.createRadialGradient(x, y + 8, 1, x, y + 8, 17);
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(255,209,102,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y + 8, 17, 0, 6.29); c.fill();
    c.fillStyle = col; c.beginPath(); c.ellipse(x, y + 8, 5.5, 7.5, 0, 0, 6.29); c.fill();
    c.fillStyle = '#fff8e6'; c.beginPath(); c.ellipse(x - 1.5, y + 5, 2, 3, 0, 0, 6.29); c.fill();
  }
}
function boat(c, x, y, ang, hull, sail) {
  c.save(); c.translate(x, y); c.rotate(ang);
  c.fillStyle = 'rgba(0,0,0,0.3)'; c.beginPath(); c.ellipse(4, 8, 58, 17, 0, 0, 6.29); c.fill();
  c.fillStyle = hull; c.beginPath();
  c.moveTo(-58, 0); c.quadraticCurveTo(-30, 20, 18, 17); c.quadraticCurveTo(50, 14, 62, -3);
  c.quadraticCurveTo(30, -12, -20, -11); c.quadraticCurveTo(-48, -10, -58, 0); c.fill();
  c.fillStyle = '#8a5a33'; c.fillRect(-34, -8, 58, 12);
  c.strokeStyle = '#4a2f18'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(2, -6); c.lineTo(2, -64); c.stroke();
  c.fillStyle = sail; c.beginPath();
  c.moveTo(5, -62); c.quadraticCurveTo(38, -36, 6, -12); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.85)'; c.beginPath();
  c.moveTo(-1, -58); c.quadraticCurveTo(-26, -36, -1, -14); c.closePath(); c.fill();
  const g = c.createRadialGradient(2, -68, 1, 2, -68, 20);
  g.addColorStop(0, 'rgba(255,209,102,0.95)'); g.addColorStop(1, 'rgba(255,209,102,0)');
  c.fillStyle = g; c.beginPath(); c.arc(2, -68, 20, 0, 6.29); c.fill();
  c.restore();
}
function buildScene() {
  const c = scene.getContext('2d');
  const water = c.createLinearGradient(0, 0, 0, H);
  water.addColorStop(0, '#0a2e4a'); water.addColorStop(0.55, '#0d3d5c'); water.addColorStop(1, '#082238');
  c.fillStyle = water; c.fillRect(0, 0, W, H);
  // moonlit wave flecks
  for (let i = 0; i < 340; i++) {
    c.strokeStyle = `rgba(150,210,240,${0.05 + rnd() * 0.13})`; c.lineWidth = 2;
    const x = rnd() * W, y = rnd() * H, len = 8 + rnd() * 26;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + len / 2, y - 3, x + len, y); c.stroke();
  }
  // dock island under the circuit
  const path = (width, style) => {
    c.strokeStyle = style; c.lineWidth = width; c.lineJoin = 'round'; c.lineCap = 'round';
    c.beginPath();
    SAMPLES.forEach((s, i) => i ? c.lineTo(s.x, s.y) : c.moveTo(s.x, s.y));
    c.closePath(); c.stroke();
  };
  path(ROAD + 74, '#3d2a18');
  path(ROAD + 60, '#6b4a2a');
  // dock planks across the apron
  c.save(); c.lineWidth = 3; c.strokeStyle = 'rgba(46,29,15,0.55)';
  for (let i = 0; i < N; i += 7) {
    const s = SAMPLES[i], r = ROAD / 2 + 29;
    c.beginPath(); c.moveTo(s.x - s.nx * r, s.y - s.ny * r); c.lineTo(s.x + s.nx * r, s.y + s.ny * r); c.stroke();
  }
  c.restore();
  // infield market plaza
  c.fillStyle = '#7c5636';
  c.beginPath(); c.ellipse(640, 378, 252, 128, 0, 0, 6.29); c.fill();
  c.fillStyle = '#8a623e';
  c.beginPath(); c.ellipse(640, 378, 232, 112, 0, 0, 6.29); c.fill();
  for (let i = 0; i < 130; i++) {
    c.fillStyle = `rgba(60,38,20,${0.12 + rnd() * 0.2})`;
    c.beginPath(); c.arc(430 + rnd() * 420, 285 + rnd() * 190, 2 + rnd() * 4, 0, 6.29); c.fill();
  }
  // road surface
  path(ROAD + 10, '#e8e3d5');
  path(ROAD, '#39424e');
  path(ROAD - 14, '#424d5a');
  // asphalt speckle
  for (let i = 0; i < 900; i++) {
    const s = SAMPLES[(rnd() * N) | 0], lane = (rnd() - 0.5) * (ROAD - 18);
    c.fillStyle = `rgba(255,255,255,${0.03 + rnd() * 0.07})`;
    c.fillRect(s.x + s.nx * lane, s.y + s.ny * lane, 2.4, 2.4);
  }
  // red/white kerbs
  for (let i = 0; i < N; i += 6) {
    const s = SAMPLES[i];
    for (const side of [-1, 1]) {
      c.save(); c.translate(s.x + s.nx * side * (ROAD / 2 + 2), s.y + s.ny * side * (ROAD / 2 + 2));
      c.rotate(s.ang); c.fillStyle = (i / 6) % 2 ? '#e63946' : '#f4f1e6';
      c.fillRect(-9, -5, 18, 10); c.restore();
    }
  }
  // centre dashes + direction chevrons
  c.fillStyle = 'rgba(255,244,214,0.75)';
  for (let i = 0; i < N; i += 14) {
    const s = SAMPLES[i];
    c.save(); c.translate(s.x, s.y); c.rotate(s.ang); c.fillRect(-11, -2.5, 22, 5); c.restore();
  }
  for (const idx of [120, 300, 470]) {
    const s = SAMPLES[idx];
    c.save(); c.translate(s.x, s.y); c.rotate(s.ang);
    c.fillStyle = 'rgba(255,209,102,0.9)';
    for (const off of [-16, 4]) {
      c.beginPath(); c.moveTo(off, -24); c.lineTo(off + 18, 0); c.lineTo(off, 24);
      c.lineTo(off + 8, 0); c.closePath(); c.fill();
    }
    c.restore();
  }
  // start/finish checker band + gantry posts
  {
    const s = SAMPLES[0];
    c.save(); c.translate(s.x, s.y); c.rotate(s.ang);
    for (let r = 0; r < 3; r++) for (let q = 0; q < 10; q++) {
      c.fillStyle = (r + q) % 2 ? '#101820' : '#ffffff';
      c.fillRect(-9 + r * 7, -ROAD / 2 + q * ROAD / 10, 7, ROAD / 10);
    }
    c.restore();
  }
  // market stalls in the infield + a few on the outer dock
  stall(c, 520, 330, 132, 84, '#ef476f', 'SATE LENTERA');
  stall(c, 716, 320, 132, 84, '#06d6a0', 'ES KELAPA');
  stall(c, 606, 438, 146, 86, '#ffb703', 'MIE DERMAGA');
  stall(c, 788, 430, 118, 78, '#4cc9f0', 'KOPI KAPAL');
  stall(c, 448, 438, 112, 76, '#c77dff', 'JAJAN PASAR');
  stall(c, 632, 386, 88, 56, '#f78c6b', 'PRIZES');
  // crates and barrels sprinkled on the apron
  for (let i = 0; i < 26; i++) {
    const s = SAMPLES[(rnd() * N) | 0], side = rnd() < 0.5 ? -1 : 1;
    const x = s.x + s.nx * side * (ROAD / 2 + 20 + rnd() * 12), y = s.y + s.ny * side * (ROAD / 2 + 20 + rnd() * 12);
    if (rnd() < 0.5) {
      c.fillStyle = '#9a6a3c'; rr(c, x - 10, y - 10, 20, 20, 3); c.fill();
      c.strokeStyle = '#5f3f20'; c.lineWidth = 2; c.strokeRect(x - 10, y - 10, 20, 20);
      c.beginPath(); c.moveTo(x - 10, y - 10); c.lineTo(x + 10, y + 10); c.moveTo(x + 10, y - 10); c.lineTo(x - 10, y + 10); c.stroke();
    } else {
      c.fillStyle = '#7a4e2d'; c.beginPath(); c.arc(x, y, 10, 0, 6.29); c.fill();
      c.strokeStyle = '#4a2f18'; c.lineWidth = 2.5;
      c.beginPath(); c.arc(x, y, 10, 0, 6.29); c.stroke();
      c.beginPath(); c.arc(x, y, 5.5, 0, 6.29); c.stroke();
    }
  }
  // boats moored in the corners
  boat(c, 104, 96, 0.5, '#b51e4b', '#ffd166');
  boat(c, 1186, 104, -0.6, '#1d7fa8', '#fff4e0');
  boat(c, 96, 646, -0.35, '#048a68', '#f78c6b');
  boat(c, 1196, 640, 0.45, '#8a3fd1', '#ffd166');
  // string lights over the market and across the straights
  lanternString(c, 448, 300, 640, 268, 34, 11);
  lanternString(c, 640, 268, 836, 302, 34, 11);
  lanternString(c, 470, 478, 640, 508, 30, 10);
  lanternString(c, 640, 508, 812, 472, 30, 10);
  lanternString(c, 330, 150, 502, 212, 26, 9);
  lanternString(c, 982, 472, 1012, 584, 24, 8);
  // vignette
  const v = c.createRadialGradient(640, 360, 420, 640, 360, 860);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(2,10,20,0.5)');
  c.fillStyle = v; c.fillRect(0, 0, W, H);
}

// ---- Dynamic drawing ---------------------------------------------------------
function drawKart(k, t) {
  const squash = 1 + k.squash * 0.14;
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath(); ctx.ellipse(3, 7, 21, 12, k.ang, 0, 6.29); ctx.fill();
  ctx.rotate(k.ang); ctx.scale(squash, 2 - squash > 0 ? 1 / squash : 1);
  // wheels
  ctx.fillStyle = '#141a21';
  for (const [wx, wy] of [[11, -13], [11, 13], [-12, -13], [-12, 13]]) { rr(ctx, wx - 6, wy - 4, 12, 8, 3); ctx.fill(); }
  ctx.fillStyle = '#39424e';
  for (const [wx, wy] of [[11, -13], [11, 13], [-12, -13], [-12, 13]]) { ctx.beginPath(); ctx.arc(wx, wy, 2.6, 0, 6.29); ctx.fill(); }
  // body with gradient + inner highlight
  const g = ctx.createLinearGradient(-18, -12, 20, 12);
  g.addColorStop(0, k.color); g.addColorStop(1, k.dark);
  ctx.fillStyle = g; rr(ctx, -19, -12, 40, 24, 9); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2; rr(ctx, -19, -12, 40, 24, 9); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; rr(ctx, -15, -10, 30, 7, 4); ctx.fill();
  // nose stripe + spoiler
  ctx.fillStyle = '#ffffff'; rr(ctx, 12, -4, 9, 8, 3); ctx.fill();
  ctx.fillStyle = k.dark; rr(ctx, -22, -14, 7, 28, 3); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(-22, -14, 7, 5);
  // seat + driver helmet with visor
  ctx.fillStyle = '#222b35'; rr(ctx, -10, -8, 16, 16, 6); ctx.fill();
  ctx.fillStyle = k.helmet; ctx.beginPath(); ctx.arc(-1, 0, 8.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(-1, 0, 8.5, Math.PI * 0.72, Math.PI * 1.28); ctx.fill();
  ctx.fillStyle = '#16222e'; rr(ctx, 3, -6, 6, 12, 3); ctx.fill();
  ctx.fillStyle = 'rgba(160,225,255,0.8)'; rr(ctx, 4.5, -5, 3, 5, 1.5); ctx.fill();
  // number roundel
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-13, 0, 6, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#16222e'; ctx.font = '900 10px Verdana, DejaVu Sans, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(String(k.i + 1), -13, 3.5);
  ctx.restore();
  if (k.shield > 0) {
    const pulse = 30 + Math.sin(t * 6 + k.i) * 2.5;
    const sg = ctx.createRadialGradient(k.x, k.y, 8, k.x, k.y, pulse);
    sg.addColorStop(0, 'rgba(120,220,255,0.05)'); sg.addColorStop(0.85, 'rgba(120,220,255,0.16)');
    sg.addColorStop(1, 'rgba(160,235,255,0.75)');
    ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(k.x, k.y, pulse, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(190,240,255,0.9)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(k.x, k.y, pulse, 0, 6.29); ctx.stroke();
  }
  // name tag
  ctx.font = k.i === 0 ? '900 13px Verdana, DejaVu Sans, sans-serif' : '700 11px Verdana, DejaVu Sans, sans-serif'; ctx.textAlign = 'center';
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(5,20,34,0.85)';
  const label = k.i === 0 ? '▼ YOU' : k.name;
  ctx.strokeText(label, k.x, k.y - 26); ctx.fillStyle = k.i === 0 ? '#ffd166' : '#eaf6ff';
  ctx.fillText(label, k.x, k.y - 26);
}
function drawCrate(c, t) {
  if (!c.active) return;
  const bob = Math.sin(t * 3.2 + c.bob) * 3;
  ctx.save(); ctx.translate(c.x, c.y + bob);
  const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
  g.addColorStop(0, 'rgba(255,209,102,0.55)'); g.addColorStop(1, 'rgba(255,209,102,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 30, 0, 6.29); ctx.fill();
  ctx.rotate(Math.sin(t * 2 + c.bob) * 0.14);
  const bg = ctx.createLinearGradient(-13, -13, 13, 13);
  bg.addColorStop(0, '#ffe29a'); bg.addColorStop(0.5, '#ffb703'); bg.addColorStop(1, '#fb8500');
  ctx.fillStyle = bg; rr(ctx, -13, -13, 26, 26, 6); ctx.fill();
  ctx.strokeStyle = '#8a4d00'; ctx.lineWidth = 2.5; rr(ctx, -13, -13, 26, 26, 6); ctx.stroke();
  ctx.fillStyle = '#fff8e6'; ctx.font = '900 19px Verdana, DejaVu Sans, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('?', 0, 7);
  ctx.restore();
}
function panel(x, y, w, h, alpha = 0.72) {
  ctx.fillStyle = `rgba(6,24,40,${alpha})`; rr(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,209,102,0.55)'; ctx.lineWidth = 2; rr(ctx, x, y, w, h, 12); ctx.stroke();
}
function drawHUD(t) {
  const p = player(), pos = positionOf(p);
  // position + lap, top-left
  panel(16, 14, 196, 92);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd166'; ctx.font = '900 44px Verdana, DejaVu Sans, sans-serif';
  ctx.fillText(`${pos}`, 30, 66);
  ctx.font = '900 19px Verdana, DejaVu Sans, sans-serif'; ctx.fillStyle = '#fff';
  ctx.fillText(['st', 'nd', 'rd'][pos - 1] || 'th', 30 + (pos > 9 ? 52 : 30), 66);
  ctx.font = '800 17px Verdana, DejaVu Sans, sans-serif'; ctx.fillStyle = '#bfe9ff';
  ctx.fillText(`LAP ${lapOf(p)}/${LAPS}`, 112, 44);
  ctx.font = '700 15px Verdana, DejaVu Sans, sans-serif'; ctx.fillStyle = '#eaf6ff';
  ctx.fillText(raceTime.toFixed(1) + 's', 112, 68);
  ctx.font = '700 12px Verdana, DejaVu Sans, sans-serif'; ctx.fillStyle = '#8fd0ee';
  ctx.fillText(`${Math.round(speedOf(p) * 0.62)} km/h`, 30, 94);
  // standings, left under the position panel
  panel(16, 116, 158, 8 * 21 + 14, 0.62);
  standings().forEach((k, i) => {
    const y = 140 + i * 21;
    if (k.i === 0) { ctx.fillStyle = 'rgba(255,209,102,0.25)'; rr(ctx, 22, y - 14, 138, 19, 5); ctx.fill(); }
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(36, y - 4, 6, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = k.i === 0 ? '900 13px Verdana, DejaVu Sans, sans-serif' : '700 13px Verdana, DejaVu Sans, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}. ${k.name}`, 48, y);
    ctx.textAlign = 'right'; ctx.fillStyle = '#bfe9ff'; ctx.font = '700 11px Verdana, DejaVu Sans, sans-serif';
    ctx.fillText(k.finished ? 'FIN' : 'L' + lapOf(k), 158, y); ctx.textAlign = 'left';
  });
  // minimap, top-right
  panel(1076, 14, 188, 128);
  ctx.save(); ctx.translate(1076, 14); ctx.scale(188 / W, 128 / H);
  ctx.strokeStyle = 'rgba(255,244,214,0.9)'; ctx.lineWidth = 26; ctx.lineJoin = 'round';
  ctx.beginPath(); SAMPLES.forEach((s, i) => i ? ctx.lineTo(s.x, s.y) : ctx.moveTo(s.x, s.y));
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = '#39424e'; ctx.lineWidth = 17; ctx.stroke();
  for (const k of karts) {
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(k.x, k.y, k.i === 0 ? 30 : 22, 0, 6.29); ctx.fill();
    if (k.i === 0) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 9; ctx.stroke(); }
  }
  ctx.restore();
  ctx.fillStyle = '#ffd166'; ctx.font = '900 12px Verdana, DejaVu Sans, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('DERMAGA CIRCUIT', 1170, 156);
  // item slot, bottom-right
  panel(1108, 606, 156, 98);
  ctx.fillStyle = '#bfe9ff'; ctx.font = '900 13px Verdana, DejaVu Sans, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('ITEM  [E]', 1186, 628);
  const item = ITEMS.find(i => i.id === p.item);
  if (p.roulette > 0) {
    const spin = ITEMS[((t * 14) | 0) % ITEMS.length];
    ctx.fillStyle = spin.color; ctx.font = '900 40px Verdana, DejaVu Sans, sans-serif'; ctx.fillText(spin.icon, 1186, 672);
  } else if (item) {
    const pop = 1 + p.squash * 0.25;
    ctx.save(); ctx.translate(1186, 660); ctx.scale(pop, pop);
    ctx.fillStyle = item.color; ctx.font = '900 42px Verdana, DejaVu Sans, sans-serif'; ctx.fillText(item.icon, 0, 14);
    ctx.restore();
    ctx.fillStyle = '#fff'; ctx.font = '900 13px Verdana, DejaVu Sans, sans-serif'; ctx.fillText(item.label, 1186, 696);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.font = '900 34px Verdana, DejaVu Sans, sans-serif'; ctx.fillText('?', 1186, 670);
    ctx.font = '700 12px Verdana, DejaVu Sans, sans-serif'; ctx.fillText('grab a crate!', 1186, 694);
  }
  if (p.shield > 0) { ctx.fillStyle = '#4cc9f0'; ctx.font = '900 12px Verdana, DejaVu Sans, sans-serif'; ctx.fillText('SHIELD ' + p.shield.toFixed(0) + 's', 1186, 644); }
  // drift charge meter, bottom-left
  if (p.drift !== 0 || p.driftCharge > 0) {
    panel(16, 646, 196, 58);
    ctx.fillStyle = '#bfe9ff'; ctx.font = '900 12px Verdana, DejaVu Sans, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('DRIFT CHARGE', 28, 668);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; rr(ctx, 28, 676, 172, 14, 7); ctx.fill();
    const k = clamp(p.driftCharge / 1.1, 0, 1);
    ctx.fillStyle = k > 0.5 ? '#06d6a0' : '#ffd166'; rr(ctx, 28, 676, 172 * k, 14, 7); ctx.fill();
  }
  // controls pill, bottom centre — always readable
  panel(356, 668, 568, 36, 0.72);
  ctx.fillStyle = '#eaf6ff'; ctx.font = '800 15px Verdana, DejaVu Sans, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('↑/W gas   ←→/AD steer   SPACE drift   E item   ↓/S brake   M mute   R restart', 640, 691);
  if (bannerT > 0 && banner) {
    const pop = 1 + 0.5 * Math.exp(-(1.5 - bannerT) * 6);
    ctx.save(); ctx.translate(640, 300); ctx.scale(pop, pop); ctx.textAlign = 'center';
    ctx.font = '900 64px Verdana, DejaVu Sans, sans-serif'; ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(6,24,38,0.9)';
    ctx.strokeText(banner, 0, 0); ctx.fillStyle = '#ffd166'; ctx.fillText(banner, 0, 0);
    ctx.restore();
  }
}
function drawTitle(t) {
  ctx.fillStyle = 'rgba(4,16,28,0.45)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '900 30px Verdana, DejaVu Sans, sans-serif'; ctx.fillStyle = '#4cc9f0';
  ctx.fillText('★  PASAR MALAM GRAND PRIX  ★', 640, 176);
  ctx.font = '900 92px Verdana, DejaVu Sans, sans-serif'; ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(6,24,38,0.92)';
  ctx.strokeText('LENTERA DERMAGA', 640, 262);
  const g = ctx.createLinearGradient(0, 190, 0, 270);
  g.addColorStop(0, '#ffe29a'); g.addColorStop(0.55, '#ffb703'); g.addColorStop(1, '#fb8500');
  ctx.fillStyle = g; ctx.fillText('LENTERA DERMAGA', 640, 262);
  ctx.font = '900 44px Verdana, DejaVu Sans, sans-serif'; ctx.strokeText('G P', 640, 318); ctx.fillStyle = '#ef476f'; ctx.fillText('G P', 640, 318);
  ctx.font = '800 21px Verdana, DejaVu Sans, sans-serif'; ctx.fillStyle = '#eaf6ff';
  ctx.fillText('8 karts · 3 laps · rocket boosts, bubble shields & sambal slicks', 640, 366);
  ctx.fillText('Drift the lantern-lit dock, thread the market, cross the line first!', 640, 396);
  const pulse = 1 + Math.sin(t * 4) * 0.04;
  ctx.save(); ctx.translate(640, 470); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#06d6a0'; rr(ctx, -190, -34, 380, 62, 16); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; rr(ctx, -190, -34, 380, 62, 16); ctx.stroke();
  ctx.fillStyle = '#06351f'; ctx.font = '900 27px Verdana, DejaVu Sans, sans-serif'; ctx.fillText('PRESS ENTER TO RACE', 0, 9);
  ctx.restore();
  panel(356, 540, 568, 96, 0.78);
  ctx.fillStyle = '#ffd166'; ctx.font = '900 16px Verdana, DejaVu Sans, sans-serif'; ctx.fillText('HOW TO DRIVE', 640, 568);
  ctx.fillStyle = '#eaf6ff'; ctx.font = '700 16px Verdana, DejaVu Sans, sans-serif';
  ctx.fillText('↑ / W gas · ← → steer · hold SPACE + steer to drift, release for boost', 640, 594);
  ctx.fillText('E uses your item · ↓ / S brake · M mute · R restart', 640, 620);
}
function drawCountdown() {
  const c = Math.ceil(countdown);
  ctx.fillStyle = 'rgba(4,16,28,0.35)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '900 34px Verdana, DejaVu Sans, sans-serif'; ctx.fillStyle = '#bfe9ff';
  ctx.fillText('LENTERA DERMAGA GP — 3 LAPS', 640, 240);
  const frac = countdown - Math.floor(countdown);
  const pop = 1 + (1 - frac) * 0.35;
  ctx.save(); ctx.translate(640, 390); ctx.scale(pop, pop);
  ctx.font = '900 150px Verdana, DejaVu Sans, sans-serif'; ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(6,24,38,0.92)';
  const label = c > 0 ? String(c) : 'GO!';
  ctx.strokeText(label, 0, 50); ctx.fillStyle = c > 0 ? '#ffd166' : '#06d6a0'; ctx.fillText(label, 0, 50);
  ctx.restore();
  // start lights
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = c <= 3 - i ? '#e63946' : 'rgba(255,255,255,0.25)';
    ctx.beginPath(); ctx.arc(580 + i * 60, 470, 20, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
  }
}
function drawFinish(t) {
  const pos = positionOf(player());
  ctx.fillStyle = 'rgba(4,16,28,0.55)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = '900 84px Verdana, DejaVu Sans, sans-serif'; ctx.lineWidth = 13; ctx.strokeStyle = 'rgba(6,24,38,0.92)';
  const title = pos === 1 ? '🏆 CHAMPION!' : `FINISHED ${pos}${['st', 'nd', 'rd'][pos - 1] || 'th'}`;
  ctx.strokeText(title, 640, 168);
  ctx.fillStyle = pos === 1 ? '#ffd166' : '#eaf6ff'; ctx.fillText(title, 640, 168);
  ctx.font = '800 22px Verdana, DejaVu Sans, sans-serif'; ctx.fillStyle = '#bfe9ff';
  ctx.fillText(pos === 1 ? 'You took the lantern-lit dock — pasar malam royalty!' : 'The market cheers you home. One more run?', 640, 208);
  panel(440, 238, 400, 8 * 34 + 58, 0.85);
  ctx.fillStyle = '#ffd166'; ctx.font = '900 18px Verdana, DejaVu Sans, sans-serif'; ctx.fillText('FINAL STANDINGS', 640, 270);
  standings().forEach((k, i) => {
    const y = 306 + i * 34;
    if (k.i === 0) { ctx.fillStyle = 'rgba(255,209,102,0.28)'; rr(ctx, 456, y - 22, 368, 30, 8); ctx.fill(); }
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(486, y - 7, 9, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = k.i === 0 ? '900 19px Verdana, DejaVu Sans, sans-serif' : '700 18px Verdana, DejaVu Sans, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}.  ${k.name}`, 508, y);
    ctx.textAlign = 'right'; ctx.fillStyle = '#bfe9ff'; ctx.font = '700 16px Verdana, DejaVu Sans, sans-serif';
    ctx.fillText(k.finished ? k.finishTime.toFixed(1) + 's' : 'lap ' + lapOf(k), 812, y);
    ctx.textAlign = 'center';
  });
  const pulse = 1 + Math.sin(t * 4) * 0.04;
  ctx.save(); ctx.translate(640, 622); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#06d6a0'; rr(ctx, -170, -30, 340, 56, 15); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; rr(ctx, -170, -30, 340, 56, 15); ctx.stroke();
  ctx.fillStyle = '#06351f'; ctx.font = '900 24px Verdana, DejaVu Sans, sans-serif'; ctx.fillText('PRESS R TO RACE AGAIN', 0, 8);
  ctx.restore();
}
function render(t) {
  ctx.save();
  const off = juice.offset();
  ctx.translate(off.x, off.y); ctx.rotate(off.rot);
  ctx.drawImage(scene, -16, -12, W + 32, H + 24);
  for (const s of slicks) {
    ctx.save(); ctx.translate(s.x, s.y);
    ctx.fillStyle = 'rgba(120,10,40,0.75)';
    ctx.beginPath(); ctx.ellipse(0, 0, 20, 13, s.x % 3, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ef476f';
    ctx.beginPath(); ctx.ellipse(-5, -3, 11, 7, 0.6, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#ffd166'; ctx.font = '900 13px Verdana, DejaVu Sans, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('◆', 0, 5);
    ctx.restore();
  }
  for (const c of crates) drawCrate(c, t);
  // speed lines while boosting
  const p = player();
  if (p && p.boost > 0 && state === 'race') {
    ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      const a = rnd() * 6.28, r = 60 + rnd() * 130;
      const x = p.x + Math.cos(a) * r, y = p.y + Math.sin(a) * r;
      ctx.beginPath(); ctx.moveTo(x, y);
      ctx.lineTo(x - Math.cos(p.ang) * 46, y - Math.sin(p.ang) * 46); ctx.stroke();
    }
  }
  for (const k of [...karts].sort((a, b) => a.y - b.y)) drawKart(k, t);
  juice.draw(ctx);
  ctx.restore();
  if (state === 'title') drawTitle(t);
  else {
    drawHUD(t);
    if (state === 'countdown') drawCountdown();
    if (state === 'finished') drawFinish(t);
  }
}

// ---- Staged screenshots (?shot=1..4, deterministic) --------------------------
function place(k, idx, lane, total, speed) {
  const p = at(idx, lane);
  k.x = p.x; k.y = p.y; k.ang = p.ang; k.idx = ((idx % N) + N) % N; k.total = total;
  k.vx = Math.cos(p.ang) * speed; k.vy = Math.sin(p.ang) * speed;
}
function stageShot(n) {
  resetRace(); state = 'race'; raceTime = 47.3;
  const p = player();
  const others = karts.filter(k => k.i !== 0);
  if (n === 1) {           // cover: mid-race, rocket boost, item in hand, lap 2, P2
    place(p, 318, -14, N + 318, 330); p.boost = 1.2; p.item = 'shield'; p.shield = 6;
    place(others[0], 344, 20, N + 344, 250);
    others.slice(1).forEach((k, i) => place(k, 300 - i * 26, (i % 3 - 1) * 30, N + 300 - i * 26, 235));
    
    juice.burst(p.x - 30, p.y, 26, ['#ffb703', '#fb8500', '#fff3d6'], 150, 0.6, 5);
    juice.popup(p.x, p.y - 52, 'ROCKET BOOST!', '#ffb703', 27);
  } else if (n === 2) {    // grid start under countdown lights
    state = 'countdown'; countdown = 2.4; raceTime = 0;
  } else if (n === 3) {    // drift through the harbour hairpin, smoke + charge
    place(p, 196, 16, N * 2 + 196, 265);
    p.ang += 0.55; p.drift = 1; p.driftCharge = 1.05; p.item = 'boost';
    others.forEach((k, i) => place(k, 168 - i * 24, (i % 3 - 1) * 30, N * 2 + 168 - i * 24, 230));
    for (let i = 0; i < 26; i++) juice.smoke(p.x - 20 - rnd() * 60, p.y + 14 + rnd() * 26, 1);
    juice.burst(p.x - 26, p.y + 16, 18, ['#06d6a0', '#ffd166'], 120, 0.5, 4);
    juice.popup(p.x, p.y - 54, 'DRIFT!', '#06d6a0', 30);
    banner = 'FINAL LAP!'; bannerT = 1.4; juice.popups = juice.popups.filter(x => x.text !== 'FINAL LAP!');
  } else if (n === 4) {    // champion finish, confetti, standings
    state = 'finished'; raceTime = 96.4;
    place(p, 14, 0, LAPS * N + 14, 190);
    p.finished = true; p.finishTime = 96.4; finishOrder = [p];
    others.forEach((k, i) => {
      place(k, 640 - i * 34, (i % 3 - 1) * 30, LAPS * N - 20 - i * 34, 220);
      if (i < 2) { k.finished = true; k.finishTime = 98.1 + i * 1.7; finishOrder.push(k); }
    });
    juice.confetti(340, 180, 110); juice.confetti(940, 170, 110); juice.confetti(640, 120, 90);
  }
}

// ---- Self-test (?test=1): rules proven without a human driver ----------------
function selfTest() {
  const results = [];
  const check = (name, ok) => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}`);
  resetRace();
  check('8 karts on grid', karts.length === 8);
  check('player starts P3', positionOf(player()) === 3);
  check('track samples closed loop', N === CTRL.length * 44 && Math.hypot(SAMPLES[0].x - SAMPLES[N - 1].x, SAMPLES[0].y - SAMPLES[N - 1].y) < 40);
  state = 'race';
  const p = player();
  place(p, N - 4, 0, N - 4, 240);
  for (let i = 0; i < 40; i++) driveKart(p, { gas: true, brake: false, steer: 0, drift: false }, 1 / 60);
  check('crossing line advances lap', lapOf(p) === 2);
  grantItem(p);
  for (let i = 0; i < 60; i++) driveKart(p, { gas: false, brake: false, steer: 0, drift: false }, 1 / 60);
  check('crate roulette grants item', !!p.item);
  p.item = 'boost'; useItem(p);
  check('boost item fires', p.boost > 0 && !p.item);
  p.item = 'slick'; useItem(p);
  check('slick drops behind', slicks.length === 1);
  place(p, 100, 0, LAPS * N - 3, 260);
  for (let i = 0; i < 40 && !p.finished; i++) driveKart(p, { gas: true, brake: false, steer: 0, drift: false }, 1 / 60);
  check('finish after 3 laps', p.finished && state === 'finished');
  // Full-race simulation: every kart (player on autopilot) for 150s.
  resetRace(); state = 'race'; raceTime = 0;
  for (let s = 0; s < 150 * 60 && state === 'race'; s++) {
    raceTime += 1 / 60;
    for (const k of karts) driveKart(k, aiInput(k, 1 / 60), 1 / 60);
    collisions(1 / 60);
  }
  check('full race sim: someone finishes 3 laps', finishOrder.length >= 1);
  check('full race sim: no NaN positions', karts.every(k => Number.isFinite(k.x) && Number.isFinite(k.y)));
  check('full race sim: pack progressed', Math.min(...karts.map(k => k.total)) > N);
  const el = document.createElement('pre');
  el.id = 'selftest';
  el.textContent = results.join('\n') + '\n' + (results.every(r => r.startsWith('PASS')) ? 'ALL PASS' : 'FAILURES PRESENT');
  document.body.appendChild(el);
  document.title = el.textContent.includes('ALL PASS') ? 'SELFTEST ALL PASS' : 'SELFTEST FAIL';
}

// ---- Boot + main loop ---------------------------------------------------------
buildScene();
resetRace();
if (SHOT >= 1 && SHOT <= 4) stageShot(SHOT);
if (params.get('test') === '1') selfTest();
let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (SHOT) juice.update(dt); // staged shots: exact poses, live particles
  else update(dt);
  render(now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
