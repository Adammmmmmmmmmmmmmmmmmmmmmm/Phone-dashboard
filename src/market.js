// Snow Market: a small 3D Christmas market game for Ride Dash.
// Source file. Build market.js from it with: npm run build (see package.json).
import * as THREE from 'three';

const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const TAU = Math.PI * 2;

// ---------- renderer, scene, camera ----------
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
const scene = new THREE.Scene();
const SKY = 0x0d1638;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 28, 75);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.fov = w < h ? 72 : 55; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

scene.add(new THREE.HemisphereLight(0xa8b8ff, 0x40384f, 1.6));
const moon = new THREE.DirectionalLight(0xc8d4ff, 1.0); moon.position.set(-30, 40, 20); scene.add(moon);
const treeGlow = new THREE.PointLight(0xffa850, 80, 30, 1.3); treeGlow.position.set(0, 4, 0); scene.add(treeGlow);

// ---------- helpers ----------
const mats = {};
const lam = c => mats['l' + c] || (mats['l' + c] = new THREE.MeshLambertMaterial({ color: c }));
const basic = c => mats['b' + c] || (mats['b' + c] = new THREE.MeshBasicMaterial({ color: c }));
function mesh(geo, mat, x = 0, y = 0, z = 0, parent = scene) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const dotTex = canvasTex(64, 64, (g, w) => {
  const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
  r.addColorStop(0, '#fff'); r.addColorStop(0.35, 'rgba(255,255,255,.8)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, w, w);
});
function glow(x, y, z, size, color, parent = scene) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: dotTex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }));
  s.position.set(x, y, z); s.scale.set(size, size, 1); parent.add(s); return s;
}
const emojiCache = {};
function emojiSprite(e, size) {
  const map = emojiCache[e] || (emojiCache[e] = canvasTex(128, 128, (g) => {
    g.font = '100px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, 64, 72);
  }));
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, fog: false }));
  s.scale.set(size, size, 1); return s;
}

// all the little coloured lights share one instanced mesh, filled at the end
const bulbList = [];
const BULB_COLORS = [0xff3b30, 0xffcc00, 0x34c3ff, 0x5cff7a, 0xff6ad5, 0xfff2c0];
function bulb(v, color) { bulbList.push({ v: v.clone(), c: new THREE.Color(color ?? BULB_COLORS[bulbList.length % BULB_COLORS.length]), ph: Math.random() * TAU }); }

// things you bump into
const circles = []; // {x,z,r}
const boxes = [];   // {x,z,cos,sin,hx,hz}
const BOUNDS = 22;

// ---------- ground ----------
const cobbles = canvasTex(256, 256, (g, w) => {
  g.fillStyle = '#5d5866'; g.fillRect(0, 0, w, w);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const l = 95 + Math.random() * 40;
    g.fillStyle = `rgb(${l},${l - 6},${l + 8})`;
    g.beginPath(); g.roundRect(x * 32 + (y % 2) * 16 + 2, y * 32 + 2, 28, 28, 8); g.fill();
    if (Math.random() < 0.5) { g.fillStyle = 'rgba(240,245,255,.75)'; g.beginPath(); g.arc(x * 32 + rand(6, 26), y * 32 + rand(6, 26), rand(3, 9), 0, TAU); g.fill(); }
  }
});
cobbles.wrapS = cobbles.wrapT = THREE.RepeatWrapping; cobbles.repeat.set(14, 14);
mesh(new THREE.CircleGeometry(130, 48).rotateX(-Math.PI / 2), lam(0xe8eef9));
mesh(new THREE.CircleGeometry(BOUNDS + 1, 64).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: cobbles }), 0, 0.01, 0);

// ---------- the big tree ----------
const TREE_LAYERS = [[2.6, 2.6, 1.6], [2.1, 2.4, 3.0], [1.6, 2.2, 4.3], [1.05, 2.0, 5.5], [0.55, 1.6, 6.6]]; // radius, height, centre y
mesh(new THREE.CylinderGeometry(0.35, 0.5, 1.4, 8), lam(0x5a3a22), 0, 0.5, 0);
for (const [r, h, y] of TREE_LAYERS) {
  mesh(new THREE.ConeGeometry(r, h, 12), lam(0x1f6a3c), 0, y, 0);
  mesh(new THREE.ConeGeometry(r * 0.45, h * 0.3, 12), lam(0xf2f6ff), 0, y + h * 0.36, 0); // snow cap
}
const starShape = new THREE.Shape();
for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, rr = i % 2 ? 0.22 : 0.5; const x = Math.sin(a) * rr, y = Math.cos(a) * rr; i ? starShape.lineTo(x, y) : starShape.moveTo(x, y); }
const star = mesh(new THREE.ExtrudeGeometry(starShape, { depth: 0.12, bevelEnabled: false }).translate(0, 0, -0.06), basic(0xffd84a), 0, 7.75, 0);
const starGlow = glow(0, 7.75, 0, 4, 0xffcf60);
function treeRadius(y) {
  let r = 0;
  for (const [R, h, c] of TREE_LAYERS) { const top = c + h / 2, bot = c - h / 2; if (y >= bot && y <= top) r = Math.max(r, R * (top - y) / h); }
  return r;
}
for (let i = 0; i < 170; i++) {
  const f = i / 170, y = 0.6 + f * 6.6, a = f * TAU * 8, r = treeRadius(y) + 0.05;
  bulb(new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r));
}
circles.push({ x: 0, z: 0, r: 2.4 });

// ---------- stalls ----------
const GOODS = [
  { id: 'ginger', e: '🍪', n: 'Gingerbread', p: 4 },
  { id: 'cocoa', e: '☕', n: 'Hot Cocoa', p: 2 },
  { id: 'nuts', e: '🌰', n: 'Chestnuts', p: 3 },
  { id: 'candle', e: '🕯️', n: 'Candles', p: 5 },
  { id: 'toy', e: '🧸', n: 'Wooden Toys', p: 6 },
  { id: 'bauble', e: '🔴', n: 'Baubles', p: 5 },
  { id: 'pretzel', e: '🥨', n: 'Pretzels', p: 3 },
  { id: 'scarf', e: '🧣', n: 'Wool Scarves', p: 6 },
  { id: 'honey', e: '🍯', n: 'Honey', p: 4 },
  { id: 'starw', e: '⭐', n: 'Straw Stars', p: 3 },
];
const STALL_R = 14;
const stalls = [];
const wood = lam(0x7a4a26), darkWood = lam(0x4e2e16), snowMat = lam(0xf4f8ff);
GOODS.forEach((good, i) => {
  const th = i / GOODS.length * TAU + Math.PI / GOODS.length;
  const g = new THREE.Group(); scene.add(g);
  g.position.set(Math.sin(th) * STALL_R, 0, Math.cos(th) * STALL_R);
  g.rotation.y = th + Math.PI; // open side (+z) faces the tree
  const roof = lam(i % 2 ? 0x2f6b3a : 0xa3262a);
  mesh(new THREE.BoxGeometry(4, 2.4, 0.15), wood, 0, 1.2, -1.15, g);
  mesh(new THREE.BoxGeometry(0.15, 2.4, 2.5), wood, -2, 1.2, 0, g);
  mesh(new THREE.BoxGeometry(0.15, 2.4, 2.5), wood, 2, 1.2, 0, g);
  mesh(new THREE.PlaneGeometry(3.8, 2.1), basic(0xd08848), 0, 1.3, -1.06, g); // warm lit inside
  mesh(new THREE.BoxGeometry(4.1, 1.05, 0.55), darkWood, 0, 0.52, 1.0, g);
  mesh(new THREE.BoxGeometry(4.2, 0.08, 0.7), lam(0xc89b6a), 0, 1.07, 1.0, g);
  const a = 0.5;
  for (const s of [1, -1]) {
    const slab = new THREE.Group(); g.add(slab);
    slab.rotation.x = s * a; slab.position.set(0, 3.3 - 1.1 * Math.sin(a), s * 1.1 * Math.cos(a));
    mesh(new THREE.BoxGeometry(4.8, 0.14, 2.3), roof, 0, 0, 0, slab);
    mesh(new THREE.BoxGeometry(4.7, 0.1, 2.1), snowMat, 0, 0.11, -s * 0.05, slab);
  }
  // sign
  const sign = canvasTex(512, 128, (c, w, h) => {
    c.fillStyle = '#3a210f'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#ffd24a'; c.lineWidth = 8; c.strokeRect(6, 6, w - 12, h - 12);
    c.fillStyle = '#fff3d6'; c.font = 'bold 58px -apple-system,system-ui,sans-serif';
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(good.e + ' ' + good.n, w / 2, h / 2 + 4);
  });
  mesh(new THREE.PlaneGeometry(2.8, 0.7), new THREE.MeshBasicMaterial({ map: sign }), 0, 2.45, 1.75, g);
  // goods on the counter
  const ware = emojiSprite(good.e, 0.75); ware.position.set(0, 1.5, 1.0); g.add(ware);
  for (const x of [-1.3, 1.3]) { const w2 = emojiSprite(good.e, 0.5); w2.position.set(x, 1.33, 1.0); g.add(w2); }
  // marker over stalls on your list
  const marker = emojiSprite(good.e, 1.4); marker.position.set(0, 4.7, 0.3); marker.visible = false; g.add(marker);
  const ring = glow(0, 4.7, 0.3, 2.6, 0xffe08a, g); ring.visible = false;
  // eave lights
  g.updateMatrixWorld(true);
  for (let k = 0; k <= 14; k++) {
    const f = k / 14, x = -2.35 + f * 4.7, sag = Math.sin(f * Math.PI * 3) ** 2 * 0.15;
    bulb(new THREE.Vector3(x, 2.78 - sag, 2.0).applyMatrix4(g.matrixWorld), k % 2 ? 0xffd27a : 0xfff4d0);
  }
  const cos = Math.cos(g.rotation.y), sin = Math.sin(g.rotation.y);
  const st = { good, g, marker, ring, x: g.position.x, z: g.position.z, cos, sin, hx: 2.1, hz: 1.3 };
  boxes.push(st); stalls.push(st);
});

// lamp posts with light strings running up to the tree top
const top = new THREE.Vector3(0, 7.3, 0);
for (let i = 0; i < 10; i++) {
  const th = (i + 0.5) / 10 * TAU, R = 9.2;
  const x = Math.sin(th) * R, z = Math.cos(th) * R;
  mesh(new THREE.CylinderGeometry(0.07, 0.1, 3.4, 6), lam(0x22252c), x, 1.7, z);
  mesh(new THREE.SphereGeometry(0.22, 10, 8), basic(0xffe2a0), x, 3.5, z);
  glow(x, 3.5, z, 2.2, 0xffc870);
  circles.push({ x, z, r: 0.15 });
  const from = new THREE.Vector3(x, 3.5, z);
  for (let k = 1; k < 22; k++) {
    const f = k / 22, p = from.clone().lerp(top, f); p.y -= Math.sin(f * Math.PI) * 0.9;
    bulb(p);
  }
}

// houses and pine trees around the square
const FACADES = [0xd9b98c, 0xc9787a, 0x8fb0c9, 0xe6d6a8, 0xa9c79a, 0xd39a6a, 0xb8a4cf];
for (let i = 0; i < 20; i++) {
  const th = i / 20 * TAU + rand(-0.05, 0.05), R = rand(32, 36);
  const w = rand(6, 8.5), h = rand(6, 10), d = 6;
  const g = new THREE.Group(); scene.add(g);
  g.position.set(Math.sin(th) * R, 0, Math.cos(th) * R); g.rotation.y = th + Math.PI;
  mesh(new THREE.BoxGeometry(w, h, d), lam(FACADES[i % FACADES.length]), 0, h / 2, 0, g);
  const roofM = mesh(new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4), snowMat, 0, h + 1.6, 0, g);
  roofM.scale.set(w * 0.74, 3.2, d * 0.74);
  const cols = Math.floor(w / 1.8), rows = Math.floor((h - 1) / 2.2);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const lit = Math.random() < 0.6;
    mesh(new THREE.PlaneGeometry(0.9, 1.2), basic(lit ? 0xffd27a : 0x2b2f4a), (c - (cols - 1) / 2) * 1.8, 1.6 + r * 2.2, d / 2 + 0.01, g);
  }
}
for (let i = 0; i < 34; i++) {
  const th = rand(0, TAU), R = rand(25, 30), x = Math.sin(th) * R, z = Math.cos(th) * R, s = rand(0.8, 1.4);
  mesh(new THREE.CylinderGeometry(0.15 * s, 0.2 * s, 0.8 * s, 6), lam(0x4a3020), x, 0.4 * s, z);
  mesh(new THREE.ConeGeometry(1.3 * s, 3.2 * s, 8), lam(0x1a4f33), x, 2.2 * s, z);
  mesh(new THREE.ConeGeometry(0.55 * s, 1.1 * s, 8), snowMat, x, 3.4 * s, z);
}

// ---------- people ----------
const SKIN = [0xf1c7a1, 0xd9a47a, 0xa86f4c, 0x7a4b30, 0xffdcc0];
const COATS = [0x2f5fa8, 0x3d7a4a, 0x8a3fa0, 0x444a55, 0xc77a2a, 0x2a8a8a, 0x6b4a3a, 0xb03050];
const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000020, transparent: true, opacity: 0.25, depthWrite: false });
function figure(coat, hat, skin) {
  const g = new THREE.Group(); scene.add(g);
  const body = new THREE.Group(); g.add(body);
  mesh(new THREE.CircleGeometry(0.45, 16).rotateX(-Math.PI / 2), shadowMat, 0, 0.02, 0, g);
  const legs = [-0.13, 0.13].map(x => mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.45, 6).translate(0, -0.22, 0), lam(0x23232b), x, 0.45, 0, body));
  mesh(new THREE.CylinderGeometry(0.27, 0.42, 1.0, 10), lam(coat), 0, 0.85, 0, body);
  mesh(new THREE.SphereGeometry(0.25, 12, 10), lam(skin), 0, 1.6, 0, body);
  mesh(new THREE.TorusGeometry(0.2, 0.08, 6, 14).rotateX(Math.PI / 2), lam(hat), 0, 1.36, 0, body);
  mesh(new THREE.ConeGeometry(0.25, 0.5, 10), lam(hat), 0, 1.92, 0, body);
  mesh(new THREE.TorusGeometry(0.22, 0.06, 6, 14).rotateX(Math.PI / 2), snowMat, 0, 1.72, 0, body);
  mesh(new THREE.SphereGeometry(0.09, 8, 6), snowMat, 0, 2.18, 0, body);
  for (const x of [-0.08, 0.08]) mesh(new THREE.SphereGeometry(0.03, 6, 4), basic(0x111111), x, 1.64, 0.23, body);
  return { g, body, legs, walk: 0 };
}
function animate(f, speed, dt) {
  f.walk += speed * dt * 3;
  const sw = Math.sin(f.walk) * Math.min(1, speed / 2);
  f.legs[0].rotation.x = sw * 0.7; f.legs[1].rotation.x = -sw * 0.7;
  f.body.position.y = Math.abs(Math.cos(f.walk)) * 0.06 * Math.min(1, speed / 2);
}
const player = figure(0xd4282d, 0x1f7a3f, 0xf1c7a1);
const pos = player.g.position; pos.set(0, 0, 10); player.g.rotation.y = Math.PI;

const npcs = [];
for (let i = 0; i < 12; i++) {
  const f = figure(COATS[i % COATS.length], BULB_COLORS[i % 5], SKIN[i % SKIN.length]);
  const a = rand(0, TAU), r = rand(5, 11);
  f.g.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
  npcs.push({ f, target: new THREE.Vector3(), wait: rand(0, 3), speed: rand(1, 1.6), stuck: 0 });
}
function npcTarget(n) {
  if (Math.random() < 0.5) {
    const s = stalls[Math.floor(Math.random() * stalls.length)];
    n.target.set(s.x * 0.8, 0, s.z * 0.8);
  } else { const a = rand(0, TAU), r = rand(4.5, 11); n.target.set(Math.sin(a) * r, 0, Math.cos(a) * r); }
}
npcs.forEach(npcTarget);

// ---------- collisions ----------
function collide(p, r, bounds = true) {
  for (const c of circles) {
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
    if (d < m && d > 1e-6) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; }
  }
  for (const b of boxes) {
    const wx = p.x - b.x, wz = p.z - b.z;
    let lx = b.cos * wx - b.sin * wz, lz = b.sin * wx + b.cos * wz;
    const qx = Math.max(-b.hx, Math.min(b.hx, lx)), qz = Math.max(-b.hz, Math.min(b.hz, lz));
    const dx = lx - qx, dz = lz - qz, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    if (d > 1e-6) { lx = qx + dx / d * r; lz = qz + dz / d * r; }
    else { // centre inside the box: leave by the nearest side
      const ex = b.hx - Math.abs(lx), ez = b.hz - Math.abs(lz);
      if (ex < ez) lx = Math.sign(lx || 1) * (b.hx + r); else lz = Math.sign(lz || 1) * (b.hz + r);
    }
    p.x = b.x + b.cos * lx + b.sin * lz; p.z = b.z - b.sin * lx + b.cos * lz;
  }
  const d = Math.hypot(p.x, p.z);
  if (bounds && d > BOUNDS) { p.x *= BOUNDS / d; p.z *= BOUNDS / d; }
}
function blocked(x, z, r, bounds = true) {
  const p = { x, z }; collide(p, r, bounds); return Math.hypot(p.x - x, p.z - z) > 0.01;
}

// ---------- coins ----------
const coinGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.08, 20).rotateX(Math.PI / 2);
const coinMat = new THREE.MeshLambertMaterial({ color: 0xffc93a, emissive: 0x7a5200 });
const coins = [];
function placeCoin(c) {
  let x, z;
  do { const a = rand(0, TAU), r = rand(3.5, BOUNDS - 0.5); x = Math.sin(a) * r; z = Math.cos(a) * r; }
  while (blocked(x, z, 0.6) || Math.hypot(x - pos.x, z - pos.z) < 3);
  c.m.position.set(x, 0.6, z); c.m.visible = true; c.away = 0;
}
for (let i = 0; i < 14; i++) {
  const m = mesh(coinGeo, coinMat); const c = { m, away: 0, ph: rand(0, TAU) };
  coins.push(c);
}

// ---------- snow ----------
const SN = 1400, snowPos = new Float32Array(SN * 3);
for (let i = 0; i < SN; i++) { snowPos[i * 3] = rand(-30, 30); snowPos[i * 3 + 1] = rand(0, 22); snowPos[i * 3 + 2] = rand(-30, 30); }
const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ size: 0.16, map: dotTex, transparent: true, depthWrite: false }));
snow.frustumCulled = false; scene.add(snow);

// ---------- fireworks ----------
const bursts = [];
function burst() {
  const n = 140, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), vel = [];
  const ox = rand(-8, 8), oy = rand(10, 15), oz = rand(-8, 8);
  for (let i = 0; i < n; i++) {
    p[i * 3] = ox; p[i * 3 + 1] = oy; p[i * 3 + 2] = oz;
    const v = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize().multiplyScalar(rand(4, 7)); vel.push(v);
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.PointsMaterial({ size: 0.5, map: dotTex, color: new THREE.Color().setHSL(Math.random(), 1, 0.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; scene.add(pts);
  bursts.push({ pts, vel, t: 0 });
  sfx.pop();
}

// ---------- bulbs (built last) ----------
const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 8, 6), new THREE.MeshBasicMaterial(), bulbList.length);
{
  const m4 = new THREE.Matrix4();
  bulbList.forEach((b, i) => { m4.makeTranslation(b.v.x, b.v.y, b.v.z); bulbs.setMatrixAt(i, m4); bulbs.setColorAt(i, b.c); });
  scene.add(bulbs);
}
const tmpC = new THREE.Color();

// ---------- sound ----------
let ac = null, muted = localStorage.getItem('snowmarket-mute') === '1';
function tone(f, t0, dur, type = 'triangle', vol = 0.12) {
  if (!ac || muted) return;
  const t = ac.currentTime + t0, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.05);
}
const sfx = {
  coin: () => { tone(1319, 0, 0.12); tone(1760, 0.06, 0.25); },
  buy: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.08, 0.35)),
  no: () => tone(196, 0, 0.3, 'square', 0.06),
  pop: () => { tone(rand(300, 500), 0, 0.4, 'sine', 0.1); },
  win: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.13, 0.4)),
  lose: () => [440, 392, 349, 294].forEach((f, i) => tone(f, i * 0.2, 0.4, 'sine')),
};
function soundBtn() { $('sound').textContent = muted ? '🔇' : '🔊'; }
$('sound').onclick = () => { muted = !muted; localStorage.setItem('snowmarket-mute', muted ? '1' : '0'); soundBtn(); };
soundBtn();

// ---------- input ----------
const joy = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
const look = { id: null, lx: 0, ly: 0 };
let yaw = 0, pitch = 0.32;
const keys = {};
const touch = $('touch');
touch.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (e.clientX < innerWidth / 2 && joy.id == null) {
    Object.assign(joy, { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 });
    $('joy').style.display = 'block'; $('joy').style.left = e.clientX + 'px'; $('joy').style.top = e.clientY + 'px';
    $('joy').firstChild.style.transform = '';
  } else if (look.id == null) Object.assign(look, { id: e.pointerId, lx: e.clientX, ly: e.clientY });
  touch.setPointerCapture?.(e.pointerId);
});
touch.addEventListener('pointermove', e => {
  if (e.pointerId === joy.id) {
    let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy; const d = Math.hypot(dx, dy), max = 50;
    if (d > max) { dx *= max / d; dy *= max / d; }
    joy.x = dx / max; joy.y = -dy / max;
    $('joy').firstChild.style.transform = `translate(${dx}px,${dy}px)`;
  } else if (e.pointerId === look.id) {
    yaw -= (e.clientX - look.lx) * 0.009; pitch = Math.max(0.05, Math.min(1.1, pitch + (e.clientY - look.ly) * 0.005));
    look.lx = e.clientX; look.ly = e.clientY;
  }
});
function release(e) {
  if (e.pointerId === joy.id) { joy.id = null; joy.x = joy.y = 0; $('joy').style.display = 'none'; }
  if (e.pointerId === look.id) look.id = null;
}
touch.addEventListener('pointerup', release); touch.addEventListener('pointercancel', release);
addEventListener('keydown', e => { keys[e.key.toLowerCase()] = true; if (e.key === ' ' || e.key === 'Enter') $('buy').click(); });
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });

// ---------- game ----------
const TIME = 180;
let state = 'menu', timeLeft = TIME, coinCount = 0, list = [], boost = 0, near = null, fwT = 0, fwLeft = 0, toastT = 0, clock = 0;
function toast(t) { $('toast').textContent = t; $('toast').style.display = 'block'; toastT = 1.8; }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1));[a[i], a[j]] = [a[j], a[i]]; } return a; }
function drawList() {
  $('list').replaceChildren(...list.map(it => {
    const s = document.createElement('span'); s.textContent = `${it.good.e} ${it.good.n} · ${it.good.p}🪙`;
    if (it.got) s.className = 'done'; return s;
  }));
  for (const s of stalls) { const want = list.some(it => it.good === s.good && !it.got); s.marker.visible = s.ring.visible = want && state === 'play'; }
}
function hud() {
  $('coins').textContent = '🪙 ' + coinCount;
  const t = Math.ceil(timeLeft);
  $('timer').textContent = Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
  $('timer').classList.toggle('low', timeLeft < 30);
}
const fmt = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
function showBest() { const b = +localStorage.getItem('snowmarket-best'); $('best').textContent = b ? 'Best: done with ' + fmt(b) + ' to spare' : ''; }
function start() {
  if (!ac) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { } }
  ac?.resume?.();
  state = 'play'; timeLeft = TIME; coinCount = 3; boost = 0;
  list = shuffle(GOODS.filter(g => g.id !== 'cocoa')).slice(0, 5).map(good => ({ good, got: false }));
  pos.set(0, 0, 10); yaw = 0; pitch = 0.32; player.g.rotation.y = Math.PI;
  coins.forEach(placeCoin);
  $('menu').classList.add('hidden'); $('end').classList.add('hidden');
  drawList(); hud();
}
function end(won) {
  state = 'end'; $('buy').style.display = 'none';
  if (won) {
    const best = +localStorage.getItem('snowmarket-best');
    const rec = timeLeft > best; if (rec) localStorage.setItem('snowmarket-best', Math.floor(timeLeft));
    $('endtitle').textContent = '🎁 All done!';
    $('endtext').textContent = `You bought everything with ${fmt(timeLeft)} to spare.` + (rec ? ' New best!' : ` Best: ${fmt(best)} to spare.`);
    sfx.win(); fwLeft = 8; fwT = 0;
  } else {
    const got = list.filter(it => it.got).length;
    $('endtitle').textContent = '🔔 Market closed';
    $('endtext').textContent = `You got ${got} of ${list.length} things. Try again?`;
    sfx.lose();
  }
  drawList();
  setTimeout(() => $('end').classList.remove('hidden'), won ? 1800 : 600);
}
$('play').onclick = start; $('again').onclick = start;
showBest();

$('buy').onclick = () => {
  if (state !== 'play' || !near) return;
  const good = near.good, item = list.find(it => it.good === good && !it.got);
  if (good.id === 'cocoa' && !item) {
    if (coinCount < good.p) { sfx.no(); return toast(`Cocoa costs ${good.p} 🪙`); }
    coinCount -= good.p; boost = 12; sfx.buy(); toast('☕ Warm and fast!');
  } else if (!item) { sfx.no(); return toast('Not on your list'); }
  else if (coinCount < good.p) { sfx.no(); return toast(`You need ${good.p - coinCount} more 🪙`); }
  else {
    coinCount -= good.p; item.got = true; sfx.buy(); toast(good.e + ' ' + good.n + ' bought!');
    drawList(); if (list.every(it => it.got)) end(true);
  }
  hud();
};

function nearStall() {
  for (const s of stalls) {
    const wx = pos.x - s.x, wz = pos.z - s.z;
    const lx = s.cos * wx - s.sin * wz, lz = s.sin * wx + s.cos * wz;
    if (Math.abs(lx) < 2.4 && lz > 1.2 && lz < 3.6) return s;
  }
  return null;
}
let buyText = '';
function updateBuy() {
  const s = state === 'play' ? nearStall() : null; near = s;
  if (!s) { $('buy').style.display = 'none'; buyText = ''; return; }
  const g = s.good, item = list.find(it => it.good === g && !it.got);
  const can = (item || g.id === 'cocoa') && coinCount >= g.p;
  const t = item || g.id === 'cocoa' ? `BUY ${g.e} ${g.n} · ${g.p}🪙` : `${g.e} ${g.n} (not on your list)`;
  if (t !== buyText) { $('buy').textContent = buyText = t; }
  $('buy').classList.toggle('off', !can);
  $('buy').style.display = 'block';
}

// ---------- main loop ----------
const camPos = new THREE.Vector3(0, 5, 16), camLook = new THREE.Vector3(), v3 = new THREE.Vector3();
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;

  // movement
  let mx = joy.x, my = joy.y;
  if (keys.w || keys.arrowup) my = 1; if (keys.s || keys.arrowdown) my = -1;
  if (keys.a || keys.arrowleft) mx = -1; if (keys.d || keys.arrowright) mx = 1;
  if (keys.q) yaw += dt * 2; if (keys.e) yaw -= dt * 2;
  const mag = Math.min(1, Math.hypot(mx, my));
  let speed = 0;
  if (state === 'play' && mag > 0.1) {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw), rx = Math.cos(yaw), rz = -Math.sin(yaw);
    let dx = fx * my + rx * mx, dz = fz * my + rz * mx; const l = Math.hypot(dx, dz); dx /= l; dz /= l;
    speed = (boost > 0 ? 8 : 5) * mag;
    pos.x += dx * speed * dt; pos.z += dz * speed * dt;
    const want = Math.atan2(dx, dz); let diff = want - player.g.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff)); player.g.rotation.y += diff * Math.min(1, dt * 12);
  }
  collide(pos, 0.45);
  animate(player, speed, dt);

  // shoppers
  for (const n of npcs) {
    const p = n.f.g.position;
    let sp = 0;
    if (n.wait > 0) n.wait -= dt;
    else {
      const dx = n.target.x - p.x, dz = n.target.z - p.z, d = Math.hypot(dx, dz);
      if (d < 0.4 || n.stuck > 2) { n.wait = rand(1, 4); n.stuck = 0; npcTarget(n); }
      else {
        sp = n.speed; const ox = p.x, oz = p.z;
        p.x += dx / d * sp * dt; p.z += dz / d * sp * dt;
        // step around the tree instead of pushing into it
        const r = Math.hypot(p.x, p.z); if (r < 3.4) { p.x += -p.z / r * sp * dt * 0.8; p.z += p.x / r * sp * dt * 0.8; }
        collide(p, 0.4);
        const moved = Math.hypot(p.x - ox, p.z - oz); n.stuck = moved < sp * dt * 0.3 ? n.stuck + dt : 0;
        const want = Math.atan2(dx, dz); let diff = want - n.f.g.rotation.y; diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        n.f.g.rotation.y += diff * Math.min(1, dt * 6);
      }
    }
    // keep people apart (and out of the player)
    const dx = p.x - pos.x, dz = p.z - pos.z, d = Math.hypot(dx, dz);
    if (d < 0.85 && d > 1e-6) { const push = (0.85 - d) / 2; p.x += dx / d * push; p.z += dz / d * push; pos.x -= dx / d * push; pos.z -= dz / d * push; }
    animate(n.f, sp, dt);
  }

  // coins
  for (const c of coins) {
    if (!c.m.visible) { if (state === 'play' && (c.away -= dt) <= 0) placeCoin(c); continue; }
    c.m.rotation.y += dt * 3; c.m.position.y = 0.6 + Math.sin(clock * 3 + c.ph) * 0.12;
    if (state === 'play' && Math.hypot(c.m.position.x - pos.x, c.m.position.z - pos.z) < 0.9) {
      c.m.visible = false; c.away = 2; coinCount++; sfx.coin(); hud();
    }
  }

  // timer
  if (state === 'play') {
    timeLeft -= dt; if (boost > 0) boost -= dt;
    if (timeLeft <= 0) { timeLeft = 0; end(false); }
    hud();
  }
  updateBuy();
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').style.display = 'none';

  // twinkle
  const fast = state === 'end' ? 4 : 1;
  for (let i = 0; i < bulbList.length; i++) {
    const b = bulbList[i], k = 0.55 + 0.45 * Math.sin(clock * 2.2 * fast + b.ph);
    bulbs.setColorAt(i, tmpC.copy(b.c).multiplyScalar(k));
  }
  bulbs.instanceColor.needsUpdate = true;
  star.rotation.y += dt; starGlow.material.opacity = 0.65 + Math.sin(clock * 3) * 0.2;
  treeGlow.intensity = 75 + Math.sin(clock * 5) * 6;
  for (const s of stalls) if (s.marker.visible) { const y = 4.7 + Math.sin(clock * 3) * 0.2; s.marker.position.y = s.ring.position.y = y; }

  // snow
  for (let i = 0; i < SN; i++) {
    const j = i * 3;
    snowPos[j + 1] -= dt * (1 + (i % 7) * 0.15);
    snowPos[j] += Math.sin(clock + i) * dt * 0.3;
    if (snowPos[j + 1] < 0) snowPos[j + 1] += 22;
    if (snowPos[j] - pos.x > 30) snowPos[j] -= 60; else if (snowPos[j] - pos.x < -30) snowPos[j] += 60;
    if (snowPos[j + 2] - pos.z > 30) snowPos[j + 2] -= 60; else if (snowPos[j + 2] - pos.z < -30) snowPos[j + 2] += 60;
  }
  snowGeo.attributes.position.needsUpdate = true;

  // fireworks
  if (fwLeft > 0 && (fwT -= dt) <= 0) { burst(); fwLeft--; fwT = 0.45; }
  for (let i = bursts.length - 1; i >= 0; i--) {
    const b = bursts[i]; b.t += dt; const a = b.pts.geometry.attributes.position;
    b.vel.forEach((v, k) => { v.y -= 5 * dt; v.multiplyScalar(0.985); a.array[k * 3] += v.x * dt; a.array[k * 3 + 1] += v.y * dt; a.array[k * 3 + 2] += v.z * dt; });
    a.needsUpdate = true; b.pts.material.opacity = Math.max(0, 1 - b.t / 2);
    if (b.t > 2) { scene.remove(b.pts); b.pts.geometry.dispose(); b.pts.material.dispose(); bursts.splice(i, 1); }
  }

  // camera
  if (state === 'menu') { yaw += dt * 0.15; }
  let dist = state === 'menu' ? 16 : 6.5;
  const target = state === 'menu' ? v3.set(0, 2, 0) : v3.set(pos.x, 1.3, pos.z);
  const camAt = d => new THREE.Vector3(
    target.x + Math.sin(yaw) * d * Math.cos(pitch),
    target.y + 0.4 + d * Math.sin(pitch),
    target.z + Math.cos(yaw) * d * Math.cos(pitch));
  if (state !== 'menu') { // pull the camera in so it never ends up inside a stall or the tree
    for (let d = 1; d <= dist; d += 0.25) {
      const c = camAt(d);
      if (c.y < 3.8 && blocked(c.x, c.z, 0.3, false) || c.y < 7.5 && Math.hypot(c.x, c.z) < 2.8) { dist = Math.max(1, d - 0.4); break; }
    }
  }
  const want = camAt(dist);
  camPos.lerp(want, Math.min(1, dt * 8)); camLook.lerp(target, Math.min(1, dt * 10));
  camera.position.copy(camPos); camera.lookAt(camLook);

  renderer.render(scene, camera);
}
requestAnimationFrame(frame);
