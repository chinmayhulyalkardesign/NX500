// Parallax: extra depths in front of the road and behind the roadside, so speed shows as layers sliding past
// each other. Everything stands at its true distance; the camera does the rest.
import { Geo, mulberry32, noise, lerp, clamp01 } from './geo.js';

// what stands in each region. mid: at the foot of the hills and along their crests. near: beside the camera
const PLACE = {
  himalaya: { mid: ['pine', 'pine', 'pine', 'poplar'], near: ['stalks', 'stalks', 'stone'], gap: 5 },
  punjab: { mid: ['poplar', 'poplar', 'tree', 'barn'], near: ['wheat', 'wheat', 'stalks'], gap: 4 },
  city: { mid: ['tower', 'tower', 'tower', 'tank'], near: ['stalks', 'stone', 'stalks'], gap: 9 },
  chambal: { mid: ['thorn', 'thorn', 'thorn', 'thorn', 'shrine'], near: ['stalks', 'stone', 'stalks'], gap: 9 },
  satpura: { mid: ['tree', 'tree', 'tree'], near: ['fern', 'fern', 'stalks'], gap: 5 },
  telangana: { mid: ['stack', 'thorn', 'palm'], near: ['agave', 'stone', 'stalks'], gap: 9 },
  tamil: { mid: ['palm', 'palm', 'palm', 'tree', 'palm', 'tree', 'gopuram'], near: ['agave', 'fern', 'fern'], gap: 7 },
  cape: { mid: ['palm', 'palm', 'tree'], near: ['agave', 'stalks'], gap: 10 },
  pune: { mid: ['thorn', 'tree'], near: ['stalks', 'stalks', 'stone'], gap: 10 },
  ghats: { mid: ['tree', 'tree'], near: ['fern', 'stalks'], gap: 7 },
  valley: { mid: ['tree', 'palm'], near: ['fern', 'stalks'], gap: 9 },
  kaas: { mid: ['thorn'], near: ['stalks', 'stone'], gap: 24 },
  creeks: { mid: ['palm', 'palm'], near: ['agave', 'stalks'], gap: 10 },
};
// simple solids: they are small, hazy and seen from every angle on an upright phone
const FAR = {
  pine(g, x, y, z, s, c) { for (let k = 0; k < 3; k++) g.beam([x, y + s * (0.6 + k * 1.5), z], [x, y + s * (3 + k * 1.55), z], s * (1.25 - k * 0.3), 0.05, g.jit(c, 0.06), 5); },
  poplar(g, x, y, z, s, c) { g.beam([x, y, z], [x, y + s * 2.6, z], s * 0.3, s * 0.62, c, 5); g.beam([x, y + s * 2.6, z], [x, y + s * 5.8, z], s * 0.62, 0.05, g.jit(c, 0.06), 5); },
  tree(g, x, y, z, s, c) { g.beam([x, y - 1, z], [x, y + s * 1.6, z], s * 0.2, s * 0.16, c, 4); g.blob(x, y + s * 2.4, z, s * 1.7, s * 1.1, s * 1.4, c, 0.16); if (g.rng() < 0.6) g.blob(x + s * 1.5, y + s * 2, z, s * 1.1, s * 0.8, s, c, 0.16); },
  thorn(g, x, y, z, s, c) { g.beam([x, y - 1, z], [x + s * 0.2, y + s * 2.1, z], s * 0.14, s * 0.1, c, 4); g.blob(x, y + s * 2.4, z, s * 2, s * 0.4, s * 1.5, c, 0.2); },
  palm(g, x, y, z, s, c) { const l = (g.rng() - 0.5) * s * 1.6, h = s * 4.4; g.beam([x, y - 1, z], [x + l, y + h, z], s * 0.14, s * 0.1, c, 4); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283; g.beam([x + l, y + h, z], [x + l + Math.cos(a) * s * 1.8, y + h - s * 0.5, z + Math.sin(a) * s * 1.8], s * 0.2, 0.03, c, 3); } },
  tower(g, x, y, z, s, c) { const w = s * (1.6 + g.rng() * 2), h = s * (4 + g.rng() * 9); g.box(x, y + h / 2 - 2, z, w, h + 4, w, g.jit(c, 0.04)); if (g.rng() < 0.5) g.box(x + w * 0.2, y + h + s * 0.4, z, w * 0.4, s * 0.9, w * 0.4, c); },
  tank(g, x, y, z, s, c) { for (const k of [-1, 1]) g.beam([x + k * s * 0.7, y - 1, z], [x + k * s * 0.45, y + s * 4, z], s * 0.12, s * 0.1, c, 4); g.beam([x, y + s * 4, z], [x, y + s * 5.4, z], s * 0.9, s * 1.1, c, 8); g.beam([x, y + s * 5.4, z], [x, y + s * 6, z], s * 1.1, 0.1, c, 8); },
  barn(g, x, y, z, s, c) { g.box(x, y + s * 0.7, z, s * 4, s * 1.8, s * 2.4, c); g.box(x, y + s * 2, z, s * 4.4, s * 0.9, s * 2.6, g.jit(c, 0.05), 0, 0.55); },
  shrine(g, x, y, z, s, c) { g.box(x, y + s * 0.7, z, s * 2, s * 1.8, s * 2, c); g.beam([x, y + s * 1.5, z], [x, y + s * 4.8, z], s * 1.1, s * 0.25, c, 7); g.beam([x, y + s * 4.8, z], [x, y + s * 6.2, z], 0.12, 0.08, c, 3); },
  gopuram(g, x, y, z, s, c) { for (let k = 0; k < 5; k++) g.box(x, y + s * (0.6 + k * 1.25), z, s * (3.6 - k * 0.5), s * 1.2, s * (2.3 - k * 0.3), g.jit(c, 0.05), 0, 0.9); g.box(x, y + s * 7, z, s * 1.8, s * 0.6, s * 0.7, c, 0, 0.6); },
  stack(g, x, y, z, s, c) { let t = y; for (let k = 0; k < 3; k++) { const r = s * (1.3 - k * 0.3); g.blob(x + (g.rng() - 0.5) * r * 0.7, t + r * 0.6, z, r * 1.3, r * 0.8, r, c, 0.16); t += r * 1.25; } },
};
// h: how tall it may be here without rising into the line of sight to the road
const NEAR = {
  // long blades arching over; wheat carries a slim ear, fern-land grass is broader
  stalks(g, x, y, z, h, c, wide = 1, ear = 0) {
    for (let i = 0; i < 8; i++) {
      const u = g.rng() - 0.5, k = h * (0.6 + g.rng() * 0.4), w = u * 1.0 + 0.14, bx = x + u * 0.45, bz = z + (g.rng() - 0.5) * 0.45, d = g.jit(c, 0.14);
      const a = [bx, y, bz], b = [bx + w * 0.22, y + k * 0.5, bz], m = [bx + w * 0.6, y + k * 0.84, bz], e = [bx + w, y + k * (ear ? 1 : 0.95), bz];
      g.beam(a, b, 0.024 * wide, 0.022 * wide, d, 3); g.beam(b, m, 0.022 * wide, 0.014 * wide, d, 3); g.beam(m, e, ear ? 0.034 : 0.014 * wide, 0.004, d, ear ? 4 : 3);
    }
  },
  wheat(g, x, y, z, h, c) { NEAR.stalks(g, x, y, z, h, c, 0.6, 1); },
  fern(g, x, y, z, h, c) { NEAR.stalks(g, x, y, z, h, c, 1.9); },
  agave(g, x, y, z, h, c) { for (let i = 0; i < 11; i++) { const a = i / 11 * 6.283, e = 0.45 + g.rng() * 0.55, r = h * 0.75 * (1.25 - e); g.beam([x + Math.cos(a) * 0.08, y, z + Math.sin(a) * 0.08], [x + Math.cos(a) * r, y + h * e, z + Math.sin(a) * r], 0.085, 0.006, g.jit(c, 0.12), 3); } },
  stone(g, x, y, z, h, c) { const r = Math.min(0.62, h * 0.6); g.lump(x, y + r * 0.35, z, r * 1.35, r * 0.85, r, c, 'rock'); if (g.rng() < 0.6) g.lump(x + r * 1.6, y + r * 0.15, z + 0.2, r * 0.6, r * 0.45, r * 0.5, c, 'rock'); },
};

// ctx: what the level already knows about its land and skyline
export function* buildLayers({ scene, X0, X1, mobile, joinL, joinR, landMat, skyMat, idAt, at, hazeAt, land, profile, ridgeH, ridgeBase, layers, waterZones, seed }) {
  const rng = mulberry32((seed ^ 0x5bd1e995) >>> 0);
  // ---------- behind: three rows, each further, paler and slower than the last ----------
  const ROWS = [{ z: -70, spread: 9, size: 1.35, v: 0.5, keep: 0.42, thin: 1 }, ...layers.slice(0, 2).map((l, i) => ({ crest: i, z: l.z - l.d * 0.86, spread: 5, size: 1.7 + i * 0.7, v: l.v * 0.86, keep: 0.6 + i * 0.13, thin: 1.5 + i * 0.6 }))];
  for (const r of ROWS) {
    let g = new Geo(rng), from = X0;
    const pad = r.crest === undefined ? 40 : 90, flush = () => { const m = g.mesh('layer', scene, skyMat); if (m) m.applyFog = false; g = new Geo(rng); };
    for (let x = X0 - (joinL ? 0 : pad); x < X1 + (joinR ? 0 : pad);) {
      yield;
      const cx = Math.min(X1, Math.max(X0, x)), id = idAt(cx), P = PLACE[id], B = at(cx), hz = hazeAt(cx), px = x + rng() * 2, pz = r.z - rng() * r.spread;
      x += P.gap * r.thin * (mobile ? 1.7 : 1) * (0.35 + rng() * 1.2);
      const clump = noise(px * 0.021 + pz, 77); if (clump < 0.33) continue;                       // stands and clearings, not a hedge
      let y;
      if (r.crest === undefined) { if (B.lake > 0.4) continue; y = land(cx, pz); if (ridgeBase(cx) + ridgeH(cx, 0) < y) y = Math.min(y, ridgeBase(cx) + 2); }
      else { const h = ridgeH(px, r.crest); if (h < 3 || (id === 'city' && r.crest === 1 && rng() < 0.3)) continue; y = ridgeBase(cx) + h * 0.96 - 0.6; }
      if (id === 'himalaya' && r.crest !== undefined && ridgeH(px, r.crest) > 17) continue;            // above the tree line
      const kind = P.mid[Math.floor(rng() * P.mid.length)], s = r.size * (0.7 + rng() * 0.6) * (kind === 'tower' ? 1.5 : 1), c = hz.map((q, m) => lerp(r.v * B.tint[m] * (0.72 + 0.4 * B.leaf), q, r.keep));
      FAR[kind](g, px, y, pz, s, c);
      if (px - from > 130) { flush(); from = px; }
    }
    flush();
  }
  // ---------- in front: sparse, and always under the line from the camera to the near edge of the road ----------
  let g = new Geo(rng), from = X0;
  const flush = () => { const m = g.mesh('near', scene, landMat); if (m) m.receiveShadows = true; g = new Geo(rng); };
  for (let x = X0 + 3; x < X1 - 3;) {
    yield;
    const z = 6.6 + rng() * 2.5, id = idAt(x), P = PLACE[id], B = at(x), y = land(x, z) - 0.06;
    const px = x; x += (mobile ? 11 : 8) + rng() * 10;
    if (waterZones.some((w) => px > w.x0 - 9 && px < w.x1 + 9) || noise(px * 0.045, 13) < 0.36) continue;
    let road = Infinity; for (let q = -14; q <= 14; q += 2) road = Math.min(road, profile(px + q));
    const h = Math.min(1.5, road + SIGHT * (z - 2.95) - 0.12 - y); if (h < 0.28) continue;
    const kind = P.near[Math.floor(rng() * P.near.length)], v = (kind === 'stone' ? B.rock * 0.8 : B.leaf * 0.78);
    // a drift of growth, tall in the middle and trailing off, never a lone object
    const n = kind === 'stone' ? 1 : mobile ? 3 : 4 + Math.floor(rng() * 4), span = kind === 'agave' ? 1.5 : 0.8;
    for (let i = 0; i < n; i++) { const u = n > 1 ? i / (n - 1) - 0.5 : 0, qx = px + u * n * span + (rng() - 0.5) * 0.4, qz = z + (rng() - 0.5) * 0.7, top = Math.min(h, road + SIGHT * (qz - 2.95) - 0.1 - y) * (1 - Math.abs(u) * 0.95) * (0.8 + rng() * 0.2); const q = v * (0.9 + rng() * 0.25); if (top > 0.2) NEAR[kind](g, qx, land(qx, qz) - 0.06, qz, top, B.tint.map((t) => t * q)); }
    if (px - from > 60) { flush(); from = px; }
  }
  flush();
}
// lowest slope of sight from any riding camera over the near edge of the road (height / distance)
export const SIGHT = 0.25;

// clouds belong to the sky and not to any stretch of road: two decks that slide at their own pace and wrap round
export function createClouds(scene, mat, mobile) {
  const rng = mulberry32(88), list = [];
  for (const [n, z, f, y0, y1, s, v] of [[mobile ? 4 : 7, -430, 0.955, 96, 150, 1, 0.985], [mobile ? 3 : 6, -560, 0.985, 88, 128, 1.15, 0.95]]) for (let i = 0; i < n; i++) {
    const g = new Geo(rng), k = 4 + Math.floor(rng() * 3), w = 17 * s;
    for (let j = 0; j < k; j++) { const u = j / (k - 1) - 0.5, r = w * (0.62 - Math.abs(u) * 0.55 + rng() * 0.18); g.blob(u * w * 3.4, r * 0.34, (rng() - 0.5) * 8, r * 1.35, r * 0.62, r * 0.7, [v, v, v * 1.004], 0.12, 0.012); }
    for (let q = 1; q < g.p.length; q += 3) if (g.p[q] < 0) g.p[q] *= 0.12;                                     // flat undersides
    for (let q = 0; q < g.c.length; q += 4) { const ny = g.n[(q / 4) * 3 + 1], shade = 0.93 + 0.07 * clamp01(0.5 + ny); g.c[q] *= shade; g.c[q + 1] *= shade; g.c[q + 2] *= shade; }
    const m = g.mesh('cloud', scene, mat); m.unfreezeWorldMatrix(); m.applyFog = false; m.alwaysSelectAsActiveMesh = false; m.doNotSyncBoundingInfo = false;
    list.push({ m, z, f, y: y0 + rng() * (y1 - y0), x: (i + rng() * 0.7) / n * 1100, d: 1.2 + rng() * 1.4 });
  }
  let t = 0;
  return (dt, cam) => { t += dt; for (const c of list) { const u = c.x - cam.x * (1 - c.f) - t * c.d, w = ((u % 1100) + 1100) % 1100 - 550; c.m.position.set(cam.x + w, cam.y * 0.9 + c.y, c.z); } };
}
