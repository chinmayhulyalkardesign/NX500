// OVERTAKE: ridden from behind, steering left and right on a two-way highway.
// India drives on the left: your lane is z < 0, oncoming traffic is z > 0.
import { MeshBuilder, StandardMaterial, DynamicTexture, Color3 } from '@babylonjs/core';
import { Geo, mulberry32, lerp } from './geo.js';

export const WIDEN = 2.1, HALF = 2.7 + WIDEN;       // metres of road either side of the centre line
const LANE = 2.4, EDGE = HALF - 0.35;
const ROUGH = 3.95, V_ROUGH = 15;                   // beyond this the tarmac has crumbled away: gravel, and you slow down
const V_MAX = 34, SIGHT = 235;

const LEN = 2100;
function road() {
  const rng = mulberry32(44), segs = [{ type: 'biome', id: 'city' }], done = { a: 0, b: 0, c: 0 };
  let len = 0, y = 0;
  const add = (s) => { segs.push({ surface: 'tarmac', ...s }); len += s.len || 0; y += (s.rise || 0) - (s.drop || 0); };
  add({ type: 'flat', len: 120 });
  while (len < LEN) {
    if (len > 620 && !done.a) { done.a = 1; segs.push({ type: 'checkpoint', bonus: 0 }, { type: 'biome', id: 'punjab' }); }
    if (len > 1240 && !done.b) { done.b = 1; segs.push({ type: 'checkpoint', bonus: 0 }, { type: 'biome', id: 'chambal' }); }
    if (len > 1720 && !done.c) { done.c = 1; segs.push({ type: 'checkpoint', bonus: 0 }); }
    if (rng() < 0.45) add({ type: 'flat', len: 40 + Math.round(rng() * 60) });
    else { const L = 60 + Math.round(rng() * 50), h = L * (0.02 + rng() * 0.025), up = y > 7 ? false : y < -5 ? true : rng() < 0.5; add(up ? { type: 'climb', len: L, rise: h } : { type: 'descent', len: L, drop: h }); }
  }
  add({ type: 'flat', len: 90 }); segs.push({ type: 'finish' });
  return segs;
}
export const LEG_OVERTAKE = {
  id: 'overtake', name: 'OVERTAKE', subtitle: 'DELHI TO GWALIOR', rules: 'trials', view: 'behind',
  timeLimit: 180, medal: { gold: 115, silver: 140 },
  bgm: { src: '/audio/bgm-creeks.mp3', rate: 1.0, volume: 0.30 },
  segments: road(),
};

// length, width, how much of the bike's own box to add is in hit()
const KIND = {
  truck: { l: 8.4, w: 2.45, v: [9, 12] }, bus: { l: 10.2, w: 2.5, v: [12, 16] }, tractor: { l: 7, w: 2.1, v: [5, 7] },
  auto: { l: 2.8, w: 1.45, v: [9, 12] }, car: { l: 4.2, w: 1.8, v: [15, 19] },
};

export function createOvertake(L, bike, scene, shadows, on) {
  const { profile, startX, finishX } = L;
  Object.assign(bike, { z: -LANE, vz: 0, lean: 0, yaw: 0, grace: 0 });
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // ---------- fixed hazards ----------
  const things = [];
  {
    let first = false;
    const rng = mulberry32(4401), strips = [-3.3, -1.7, 0, 1.7, 3.3];
    for (let x = startX + 130; x < finishX - 70;) {
      const hard = (x - startX) / (finishX - startX), r = rng();
      if (!first && x > startX + 290) { first = true; things.push({ kind: 'cow', x, z: 0.1, rx: 0.42, rz: 0.95, sit: false, tone: 0.1 }); x += 60; continue; }      // everyone meets one early
      if (r < 0.52) {                                   // potholes: one to three of the five strips, never a wall
        const n = 1 + (rng() < 0.25 + 0.45 * hard ? 1 : 0) + (rng() < 0.3 * hard ? 1 : 0), pick = [...strips].sort(() => rng() - 0.5).slice(0, n);
        for (const z of pick) things.push({ kind: 'pothole', x: x + rng() * 5, z: z + (rng() - 0.5) * 0.5, rx: 0.8 + rng() * 0.9, rz: 0.5 + rng() * 0.4 });
      } else if (r < 0.7) {                              // cattle: one on the centre line or a few along the edge
        if (rng() < 0.55) things.push({ kind: 'cow', x, z: (rng() - 0.5) * 0.5, rx: 0.42, rz: 0.95, sit: rng() < 0.6, tone: rng() });
        else { const s = rng() < 0.6 ? -1 : 1, n = 2 + (rng() < 0.4 ? 1 : 0); for (let k = 0; k < n; k++) things.push({ kind: 'cow', x: x + k * 3.4, z: s * (4.0 - rng() * 0.6), rx: 0.42, rz: 0.95, sit: rng() < 0.3, tone: rng() }); }
      } else if (r < 0.82) things.push({ kind: 'tyre', x, z: (rng() - 0.5) * 6, rx: 0.6, rz: 0.6 });
      else if (r < 0.9) { const s = rng() < 0.7 ? -1 : 1; things.push({ kind: 'boulder', x, z: s * (3.7 + rng() * 0.6), rx: 0.55, rz: 0.6 }); }
      else {                                            // broken-down truck: the driver has put stones out behind it
        things.push({ kind: 'parked', x: x + 26, z: -3.55, rx: KIND.truck.l / 2, rz: KIND.truck.w / 2 });
        for (let k = 0; k < 3; k++) things.push({ kind: 'stone', x: x + k * 4, z: -4.4 + k * 0.75, rx: 0.3, rz: 0.3 });
        x += 30;
      }
      x += lerp(62, 34, hard) * (0.7 + rng() * 0.6);
    }
  }
  const mat = new StandardMaterial('traffic', scene); mat.specularColor = new Color3(0.08, 0.08, 0.08); mat.backFaceCulling = false;
  const g0 = (v) => [v, v, v * 1.02], RED = [1, 0.16, 0.16];
  {
    const rng = mulberry32(9), g = new Geo(rng);
    const patch = (t, k, v, lift) => { const n = 10, o = rng() * 6, P = Array.from({ length: n }, (_, i) => { const a = i / n * 6.283 + o, q = k * (0.82 + rng() * 0.36), x = t.x + Math.cos(a) * t.rx * q; return [x, profile(x) + lift, t.z + Math.sin(a) * t.rz * q]; }); for (let i = 0; i < n; i++) g.tri([t.x, profile(t.x) + lift, t.z], P[i], P[(i + 1) % n], g0(v)); };
    for (const t of things) {
      const y = profile(t.x);
      if (t.kind === 'pothole') { patch(t, 1.3, 0.34, 0.03); patch(t, 1, 0.06, 0.04); if (rng() < 0.4) patch({ ...t, rx: t.rx * 0.5, rz: t.rz * 0.5 }, 1, 0.5, 0.05); }
      else if (t.kind === 'boulder') { g.blob(t.x, y + 0.32, t.z, 0.62, 0.52, 0.66, g0(0.2), 0.18); for (let i = 0; i < 5; i++) g.blob(t.x + (rng() - 0.5) * 2, y + 0.05, t.z + (rng() - 0.5) * 1.6, 0.09, 0.07, 0.09, g0(0.3), 0.3); }
      else if (t.kind === 'cow') {
        const at = g.p.length, na = g.n.length;
        const c = g0(t.tone < 0.6 ? 0.95 : t.tone < 0.85 ? 0.42 : 0.2), d = t.sit ? -0.55 : 0, h = t.tone < 0.5 ? 1 : -1, b = y + d;
        g.box(t.x, b + 1.02, t.z, 1.35, 0.62, 0.56, c, 0, 0.86); g.box(t.x + h * 0.42, b + 1.38, t.z, 0.34, 0.2, 0.3, c, 0, 0.6);      // body and hump
        g.beam([t.x + h * 0.6, b + 1.15, t.z], [t.x + h * 0.95, b + 1.42, t.z], 0.19, 0.15, c, 6); g.box(t.x + h * 1.1, b + 1.4, t.z, 0.46, 0.24, 0.24, c, 0, 0.8);
        for (const q of [-1, 1]) { g.beam([t.x + h * 0.98, b + 1.52, t.z + q * 0.08], [t.x + h * 0.92, b + 1.86, t.z + q * 0.2], 0.035, 0.012, g0(0.12), 4); g.box(t.x + h * 0.93, b + 1.45, t.z + q * 0.2, 0.08, 0.1, 0.2, c); }
        if (!t.sit) for (const lx of [-0.52, 0.5]) for (const q of [-1, 1]) g.beam([t.x + lx, y, t.z + q * 0.19], [t.x + lx, y + 0.8, t.z + q * 0.19], 0.055, 0.085, c, 5);
        else g.box(t.x, y + 0.12, t.z + 0.1, 1.3, 0.22, 0.7, c);
        g.beam([t.x - h * 0.68, b + 1.25, t.z], [t.x - h * 0.8, b + 0.65, t.z], 0.03, 0.05, g0(0.14), 4);
        for (let i = at; i < g.p.length; i += 3) { const dx = g.p[i] - t.x, dz = g.p[i + 2] - t.z; g.p[i] = t.x - dz; g.p[i + 2] = t.z + dx; }
        for (let i = na; i < g.n.length; i += 3) { const a = g.n[i]; g.n[i] = -g.n[i + 2]; g.n[i + 2] = a; }
      } else if (t.kind === 'stone') g.blob(t.x, y + 0.14, t.z, 0.3, 0.24, 0.3, g0(0.25), 0.2);
      else if (t.kind === 'tyre') { let p = null; for (let i = 0; i <= 6; i++) { const a = 0.3 + i / 6 * 2.5, q = [t.x + (i - 3) * 0.07, y + Math.sin(a) * 0.34, t.z - Math.cos(a) * 0.62]; if (p) g.beam(p, q, 0.12, 0.12, g0(0.08), 4); p = q; } for (let i = 0; i < 4; i++) g.box(t.x + (rng() - 0.5) * 1.6, y + 0.04, t.z + (rng() - 0.5) * 1.4, 0.3, 0.06, 0.16, g0(0.1), rng() * 3); }
    }
    // the edge of the tarmac has broken away
    for (const s of [-1, 1]) { let a = null; for (let x = startX - 190; x < finishX + 190; x += 1.4 + rng() * 1.8) { const q = [x, ROUGH + (rng() - 0.35) * 0.42]; if (a) { const v = 0.6 + rng() * 0.08, yy = (u) => profile(u) + 0.028; g.quad([a[0], yy(a[0]), s * a[1]], [q[0], yy(q[0]), s * q[1]], [q[0], yy(q[0]), s * (HALF + 0.05)], [a[0], yy(a[0]), s * (HALF + 0.05)], [v * 1.13, v * 1.1, v * 1.04], [x, -50, s * 4]); if (rng() < 0.5) g.blob(x, yy(x), s * (4.2 + rng() * 0.5), 0.09, 0.06, 0.1, g0(0.42), 0.3); } a = q; } }
    const m = g.mesh('roadThings', scene, mat); if (m) { m.receiveShadows = true; shadows.addShadowCaster(m); }
  }

  // ---------- vehicles: built facing +x, rear towards you ----------
  const wheels = (g, xs, z, r) => { for (const x of xs) for (const s of [-1, 1]) g.beam([x, r, s * z - 0.13], [x, r, s * z + 0.13], r, r, g0(0.07), 9); };
  const tails = (g, x, y, z) => { for (const s of [-1, 1]) g.box(x, y, s * z, 0.06, 0.18, 0.26, RED); };
  const heads = (g, x, y, z) => { for (const s of [-1, 1]) g.box(x, y, s * z, 0.06, 0.2, 0.28, [1.25, 1.25, 1.2]); };
  const BUILD = {
    truck(g) {      // high-sided goods carrier: crown over the cab, load roped down under a tarpaulin
      wheels(g, [-2.9, -1.9, 2.8], 1.0, 0.5);
      g.box(-0.9, 0.95, 0, 6.6, 0.3, 2.2, g0(0.16)); g.box(-1.1, 2.05, 0, 6.1, 2.0, 2.42, g0(0.5)); for (let i = 0; i < 7; i++) for (const s of [-1, 1]) g.box(-3.9 + i * 0.95, 2.05, s * 1.23, 0.12, 2.0, 0.05, g0(0.3));
      g.box(-1.1, 3.25, 0, 5.8, 0.5, 2.2, g0(0.28), 0, 0.82);
      g.box(3.1, 1.75, 0, 1.9, 1.9, 2.3, g0(0.72)); g.box(3.25, 2.95, 0, 1.5, 0.55, 2.36, g0(0.86), 0, 0.85); g.box(4.06, 2.1, 0, 0.05, 0.75, 2.0, g0(0.12));
      g.box(-4.18, 1.2, 0, 0.06, 0.34, 2.4, g0(0.1)); tails(g, -4.22, 1.2, 1.0); heads(g, 4.08, 1.15, 0.85);
    },
    bus(g) {
      wheels(g, [-3.2, 3.3], 1.05, 0.5); g.box(0, 1.85, 0, 10.1, 2.5, 2.46, g0(0.74)); g.box(0, 3.2, 0, 9.6, 0.25, 2.2, g0(0.5));
      for (const s of [-1, 1]) { g.box(0, 2.35, s * 1.24, 9.0, 0.8, 0.03, g0(0.14)); g.box(0, 1.35, s * 1.24, 10.1, 0.16, 0.04, g0(0.3)); }
      g.box(-5.07, 2.45, 0, 0.04, 0.8, 2.0, g0(0.13)); g.box(5.07, 2.2, 0, 0.04, 1.2, 2.2, g0(0.12)); tails(g, -5.1, 1.1, 1.0); heads(g, 5.1, 1.0, 0.9);
      for (let i = 0; i < 6; i++) g.box(-3.4 + i * 1.1, 3.55, (g.rng() - 0.5) * 0.8, 0.8, 0.5, 0.8, g.jit(g0(0.35), 0.2), g.rng());
    },
    tractor(g) {    // trolley heaped with straw, wider than the thing pulling it
      wheels(g, [-2.2, -1.2], 0.95, 0.42); g.box(-1.7, 0.95, 0, 3.6, 0.9, 2.1, g0(0.42)); for (let i = 0; i < 9; i++) g.blob(-3 + g.rng() * 2.7, 1.7 + g.rng() * 0.7, (g.rng() - 0.5) * 1.5, 0.75, 0.6, 0.75, g0(0.8), 0.2);
      for (const s of [-1, 1]) { g.beam([1.4, 0.75, s * 0.8 - 0.18], [1.4, 0.75, s * 0.8 + 0.18], 0.75, 0.75, g0(0.08), 10); g.beam([2.95, 0.42, s * 0.65 - 0.1], [2.95, 0.42, s * 0.65 + 0.1], 0.42, 0.42, g0(0.08), 9); }
      g.box(2.4, 1.15, 0, 1.9, 0.75, 0.75, g0(0.3)); g.box(1.2, 1.3, 0, 0.7, 0.5, 0.6, g0(0.2)); g.blob(1.2, 2.0, 0, 0.26, 0.42, 0.28, g0(0.12), 0.1); g.blob(1.2, 2.5, 0, 0.17, 0.18, 0.17, g0(0.9), 0.1); g.box(-3.52, 0.8, 0.8, 0.05, 0.16, 0.16, RED);
    },
    auto(g) {
      wheels(g, [-0.85], 0.62, 0.27); g.beam([1.05, 0.27, -0.08], [1.05, 0.27, 0.08], 0.27, 0.27, g0(0.08), 9);
      g.box(-0.3, 0.7, 0, 2.0, 0.65, 1.4, g0(0.2)); g.box(0.95, 0.75, 0, 0.6, 0.7, 0.8, g0(0.2), 0, 0.8); g.box(-0.25, 1.78, 0, 2.1, 0.22, 1.42, g0(0.14), 0, 0.88); for (const x of [-1.2, 0.65]) for (const s of [-1, 1]) g.box(x, 1.35, s * 0.64, 0.07, 0.75, 0.07, g0(0.15));
      g.box(-1.31, 1.35, 0, 0.03, 0.5, 1.0, g0(0.7)); tails(g, -1.33, 0.75, 0.55); heads(g, 1.27, 0.85, 0.12);
    },
    car(g) {
      wheels(g, [-1.3, 1.3], 0.8, 0.32); g.box(0, 0.68, 0, 4.2, 0.62, 1.76, g0(0.82)); g.box(-0.2, 1.24, 0, 2.3, 0.56, 1.55, g0(0.16), 0, 0.82); g.box(-0.2, 1.53, 0, 1.85, 0.05, 1.26, g0(0.8));
      tails(g, -2.12, 0.78, 0.7); heads(g, 2.12, 0.7, 0.66);
    },
  };
  const proto = {}; { const rng = mulberry32(7); for (const k of Object.keys(BUILD)) { const g = new Geo(rng); BUILD[k](g); const m = g.mesh('v-' + k, scene, mat); m.unfreezeWorldMatrix(); m.doNotSyncBoundingInfo = false; m.receiveShadows = true; m.setEnabled(false); proto[k] = m; } }
  // painted on the back of nearly every truck in the country
  const board = MeshBuilder.CreatePlane('horn', { width: 2.2, height: 0.62, sideOrientation: 2 }, scene);
  {
    const t = new DynamicTexture('hornTex', { width: 512, height: 144 }, scene, true), c = t.getContext();
    c.fillStyle = '#f1f1ef'; c.fillRect(0, 0, 512, 144); c.strokeStyle = '#17181a'; c.lineWidth = 8; c.strokeRect(8, 8, 496, 128); c.fillStyle = '#17181a'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = '900 62px "Arial Black", Arial, sans-serif'; c.fillText('HORN', 118, 76); c.fillText('OK', 262, 76); c.font = '900 44px "Arial Black", Arial, sans-serif'; c.fillText('PLEASE', 402, 78); t.update();
    const m = new StandardMaterial('hornMat', scene); m.diffuseTexture = t; m.specularColor = Color3.Black(); m.emissiveColor = new Color3(0.25, 0.25, 0.25); board.material = m; board.isPickable = false; board.setEnabled(false);
  }
  const pool = {}, live = [];
  const take = (kind) => {
    const free = (pool[kind] ??= []).pop(); if (free) { free.setEnabled(true); free.visibility = 1; for (const c of free.getChildMeshes()) c.visibility = 1; return free; }
    const m = proto[kind].clone('car-' + kind); m.setEnabled(true); shadows.addShadowCaster(m);
    if (kind === 'truck') { const b = board.clone('hornBoard'); b.setEnabled(true); b.parent = m; b.position.set(-4.24, 2.25, 0); b.rotation.y = Math.PI / 2; b.scaling.x = -1; }
    return m;
  };
  const release = (o) => { o.m.setEnabled(false); pool[o.kind].push(o.m); };
  const place = (o) => { const e = o.dir * KIND[o.kind].l * 0.3, ya = profile(o.x + e), yb = profile(o.x - e); o.m.position.set(o.x, profile(o.x), o.z); o.m.rotation.set(0, (o.dir < 0 ? Math.PI : 0) - (o.vz || 0) * 0.06 * o.dir, Math.atan2(ya - yb, Math.abs(e) * 2)); };
  const parked = things.filter((t) => t.kind === 'parked').map((t) => { const m = take('truck'); const o = { kind: 'truck', x: t.x, z: t.z, dir: 1, m }; place(o); return o; });

  let rng, nextSame, nextOn, clock;
  const room = (x, dir) => !live.some((o) => o.dir === dir && Math.abs(o.x - x) < 17);
  const spawn = (kind, x, z, dir, v, extra) => { const o = { kind, x, z, z0: z, dir, v, vz: 0, m: take(kind), ph: rng() * 6, ...extra }; live.push(o); place(o); return o; };
  const reset = () => {
    for (const o of live) release(o); live.length = 0; rng = mulberry32(2811); clock = 0;
    nextSame = startX + 40; nextOn = startX + 60;
    Object.assign(bike, { z: -LANE, vz: 0, lean: 0, yaw: 0, grace: 0, dead: false, queued: false });
  };
  const pickV = (k) => lerp(...KIND[k].v, rng());

  function traffic(dt, quiet) {
    clock += dt;
    const p = clamp((bike.x - startX) / (finishX - startX), 0, 1);
    if (!quiet && bike.x > nextSame && bike.x + SIGHT < finishX + 60 && room(bike.x + SIGHT * 0.8, 1)) {
      const k = ['truck', 'truck', 'auto', 'bus', 'tractor', 'car'][Math.floor(rng() * (p > 0.3 ? 6 : 4))], v = k === 'car' ? 13 : pickV(k);
      spawn(k, bike.x + SIGHT * 0.8, rng() < 0.3 + 0.15 * p ? -1.35 : -LANE + (rng() - 0.5) * 0.5, 1, v);        // some hog the middle: pass those on the left
      nextSame = bike.x + lerp(74, 48, p) * (0.7 + rng() * 0.6);
    }
    if (!quiet && bike.x > nextOn && bike.x > startX + 60 && room(bike.x + SIGHT, -1)) {
      const k = ['car', 'truck', 'bus', 'auto', 'car'][Math.floor(rng() * 5)];
      const o = spawn(k, bike.x + SIGHT, rng() < 0.15 + 0.25 * p ? 1.55 : LANE + (rng() - 0.5) * 0.4, -1, pickV(k));
      // the one every rider here knows: somebody overtaking straight at you
      if (p > 0.3 && k !== 'car' && rng() < 0.38) spawn('car', o.x + 26, LANE, -1, o.v + 8, { swing: o });
      nextOn = bike.x + lerp(105, 58, p) * (0.65 + rng() * 0.7);
    }
    for (let i = live.length - 1; i >= 0; i--) {
      const o = live[i], K = KIND[o.kind]; let v = o.v;
      for (const q of live) if (q !== o && q.dir === o.dir && Math.abs(q.z - o.z) < 1.8) { const gap = (q.x - o.x) * o.dir - (KIND[q.kind].l + K.l) / 2; if (gap > -3 && gap < 11 && (q.x - o.x) * o.dir > 0) v = Math.min(v, Math.max(0, (q.now ?? q.v) + (gap - 3.5) * 1.2)); }
      // same-way traffic also will not run you down from behind if you slow in front of it
      if (o.dir > 0 && !bike.dead && Math.abs(bike.z - o.z) < 1.7) { const gap = bike.x - o.x - K.l / 2; if (gap > 0 && gap < 12) v = Math.min(v, Math.max(0, bike.v - 1)); }
      let tz = o.z0;
      if (o.swing) { const past = o.x < o.swing.x - 11 || !live.includes(o.swing); if (!past && o.x - bike.x < 175) tz = -1.55; }
      else if (o.kind === 'auto') tz = o.z0 + Math.sin(clock * 0.7 + o.ph) * 0.6;
      for (const t of things) {                          // drivers go round cattle and breakdowns
        if (t.kind !== 'cow' && t.kind !== 'parked') continue;
        const d = (t.x - o.x) * o.dir; if (d < -K.l / 2 - t.rx - 1 || d > 38) continue;
        const need = K.w / 2 + t.rz + 0.25; if (Math.abs(t.z - tz) < need) tz = t.z + (Math.abs(t.z) < 1 ? o.dir < 0 ? 1 : -1 : t.z < 0 ? 1 : -1) * need;
      }
      const want = clamp((tz - o.z) * 1.6, -3.4, 3.4); o.vz += (want - o.vz) * Math.min(1, dt * 4);
      o.z += o.vz * dt; o.now = v; o.x += o.dir * v * dt; place(o);
      if (!o.passed && ((o.dir < 0 && o.x < bike.x + 1) || (o.dir > 0 && o.x < bike.x - 1))) { o.passed = true; if (!bike.dead) on.pass(Math.abs(o.z - bike.z) - K.w / 2, o.dir < 0 ? bike.v + o.v : Math.max(0, bike.v - o.v), K.l); }
      if (o.dir < 0 && !o.horn && o.x - bike.x < 62 && o.x > bike.x && Math.abs(o.z - bike.z) < K.w / 2 + 0.7 && !bike.dead) { o.horn = true; on.horn(o.kind); }
      if (o.x < bike.x - 45 || o.x > bike.x + SIGHT + 90) { release(o); live.splice(i, 1); }
    }
  }
  const hit = () => {
    for (const o of live) { const K = KIND[o.kind]; if (Math.abs(o.x - bike.x) < K.l / 2 + 0.85 && Math.abs(o.z - bike.z) < K.w / 2 + 0.3) return o.dir < 0 ? 'HEAD-ON' : 'REAR-ENDED ' + (o.kind === 'auto' ? 'AN AUTO' : 'A ' + o.kind.toUpperCase()); }
    for (const t of things) {
      const dx = Math.abs(t.x - bike.x); if (dx > t.rx + 1) continue; const dz = Math.abs(t.z - bike.z);
      if (t.kind === 'pothole') { if ((dx / (t.rx + 0.15)) ** 2 + (dz / (t.rz + 0.05)) ** 2 < 1) return 'POTHOLE'; }
      else if (dx < t.rx + 0.75 && dz < t.rz + 0.28) return t.kind === 'parked' ? 'BROKEN-DOWN TRUCK' : t.kind === 'tyre' ? 'BURST TYRE' : t.kind === 'cow' ? 'HOLY COW' : 'ROCK';
    }
    return null;
  };

  // a vehicle between the camera and the rider turns to glass
  function clearView(cx, cz, dt) {
    for (const o of [...live, ...parked]) {
      const K = KIND[o.kind], inWay = o.x + K.l / 2 > cx - 1 && o.x < bike.x - 0.5 && Math.abs(o.z - (cz + bike.z) / 2) < K.w / 2 + 0.55;
      const v = o.m.visibility + ((inWay ? 0 : 1) - o.m.visibility) * Math.min(1, dt * 20), q = v > 0.985 ? 1 : v < 0.03 ? 0 : v;
      if (q !== o.m.visibility) { o.m.visibility = q; for (const c of o.m.getChildMeshes()) c.visibility = q; }
    }
  }

  // assist: the ride-off after the finish steers itself and cannot fail
  function step(dt, input, assist) {
    traffic(dt, assist);
    if (bike.dead) return;
    const gas = input.throttle;
    const a = input.brake ? -15 : gas ? Math.min(8.5, (V_MAX - bike.v) * 0.55) : -1.6;
    bike.v = Math.max(0, bike.v + a * dt);
    if (assist) for (const o of live) { const gap = o.x - bike.x - KIND[o.kind].l / 2; if (o.dir > 0 && gap > -2 && gap < 26 && Math.abs(o.z - bike.z) < 2.2) bike.v = Math.min(bike.v, Math.max(0, o.v * (gap - 5) / 14)); }
    const dir = assist ? clamp((-LANE - bike.z) * 0.8, -1, 1) : (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const reach = dir * (3.6 + Math.min(30, bike.v) * 0.16) * clamp(bike.v / 5, 0.35, 1);      // at a standstill you can still paddle it sideways
    bike.vz += (reach - bike.vz) * Math.min(1, dt * (dir ? 8 : 11));
    bike.z = clamp(bike.z + bike.vz * dt, -EDGE, EDGE);
    if (Math.abs(bike.z) >= EDGE - 0.01) bike.vz = 0;
    bike.rough = Math.abs(bike.z) > ROUGH; if (bike.rough && bike.v > V_ROUGH) bike.v -= 17 * dt;
    bike.x += bike.v * dt; bike.y = profile(bike.x); bike.vx = bike.v; bike.grounded = true;
    const s = (profile(bike.x + 0.6) - profile(bike.x - 0.6)) / 1.2;
    bike.pitch += (Math.atan(s) - (input.brake && bike.v > 2 ? 0.035 : 0) - bike.pitch) * Math.min(1, dt * 9);
    bike.lean += (bike.vz * 0.062 - bike.lean) * Math.min(1, dt * 9); bike.yaw += (Math.atan2(bike.vz, Math.max(8, bike.v)) * 0.8 - bike.yaw) * Math.min(1, dt * 10);
    bike.grace = Math.max(0, bike.grace - dt);
    if (!assist && !bike.grace) { const why = hit(); if (why) { bike.dead = true; on.crash(why); } }
  }
  // back a little way behind, with room: nothing near you, and a moment in which nothing can hit you
  function respawn() {
    for (let i = live.length - 1; i >= 0; i--) if (Math.abs(live[i].x - bike.x) < 70) { release(live[i]); live.splice(i, 1); }
    let z = -LANE; const x = Math.max(startX + 2, bike.x - 16), blocked = (q) => things.some((t) => t.x > x - 4 && t.x < x + 42 && Math.abs(t.z - q) < t.rz + 0.9);
    for (const q of [-LANE, 0, -1.2, LANE, -4.2, 1.2, 4.2]) if (!blocked(q)) { z = q; break; }
    Object.assign(bike, { x, y: profile(x), z, vz: 0, lean: 0, yaw: 0, v: 15, vx: 15, dead: false, grounded: true, grace: 1.6, pitch: 0 });
  }
  reset();
  return { step, clearView, reset, restart: reset, respawn, live, things, KIND };
}
