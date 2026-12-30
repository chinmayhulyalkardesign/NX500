// Crystalline shards. The bike breaks into pieces placed where its bodywork actually was, so
// for an instant it still reads as a bike. Shards stay where they fall for the rest of the run.
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core';
import { Geo } from './geo.js';

const G = 12, PER_BURST = 110, KEEP = 5;

// one point per occupied cell of a mesh: a cheap, even sampling of its shape
export function sampleShape(mesh, cell) {
  const p = mesh.getVerticesData('position'), seen = new Map();
  for (let i = 0; i < p.length; i += 3) {
    const k = `${Math.round(p[i] / cell)},${Math.round(p[i + 1] / cell)},${Math.round(p[i + 2] / cell)}`;
    if (!seen.has(k)) seen.set(k, [p[i], p[i + 1], p[i + 2]]);
  }
  return [...seen.values()];
}

export function createDebris(scene, shadows, groundAt, mats) {
  const pools = {};
  const q = new Quaternion(), m = new Matrix(), sv = new Vector3(), pv = new Vector3();
  for (const [name, mat] of Object.entries(mats)) {
    const g = new Geo(Math.random), T = [0, 1.25, 0], B = [0.1, -1, 0.05];
    const ring = [[0.62, 0.1, 0.1], [-0.1, -0.05, 0.42], [-0.55, 0.2, -0.05], [0.05, 0, -0.38]];
    ring.forEach((a, i) => { const b = ring[(i + 1) % 4]; g.tri(T, a, b, [1, 1, 1], [0, 0, 0]); g.tri(B, a, b, [0.72, 0.72, 0.72], [0, 0, 0]); });
    const mesh = g.mesh('shard-' + name, scene, mat), n = PER_BURST * KEEP;
    mesh.unfreezeWorldMatrix(); mesh.alwaysSelectAsActiveMesh = true;
    const buf = new Float32Array(n * 16);
    mesh.thinInstanceSetBuffer('matrix', buf, 16, false);
    mesh.receiveShadows = true; shadows.addShadowCaster(mesh);
    pools[name] = { mesh, buf, items: new Array(n).fill(null), head: 0, dirty: true };
  }
  const write = (pool, i) => {
    const s = pool.items[i];
    if (!s) { pool.buf.fill(0, i * 16, i * 16 + 16); return; }
    Quaternion.RotationYawPitchRollToRef(s.a[0], s.a[1], s.a[2], q);
    Matrix.ComposeToRef(sv.set(s.r * 0.8, s.r * s.l, s.r * 0.8), q, pv.set(s.p[0], s.p[1], s.p[2]), m);
    m.copyToArray(pool.buf, i * 16);
  };
  return {
    // points: world positions; v: [vx, vy]; power: how hard it bursts from its centre
    burst(name, points, v, power, size) {
      const pool = pools[name], c = points.reduce((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [0, 0, 0]).map((k) => k / points.length);
      const step = Math.max(1, points.length / PER_BURST);
      for (let k = 0; k < points.length; k += step) {
        const p = points[Math.floor(k)], d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], j = () => (Math.random() - 0.5) * 2;
        const f = power * (0.5 + Math.random());
        pool.items[pool.head] = {
          p: [...p], r: size * (0.55 + Math.random() * 0.95), l: 0.8 + Math.random() * 0.9, a: [Math.random() * 6, Math.random() * 6, Math.random() * 6],
          w: [j() * 9, j() * 9, j() * 9], rest: false,
          v: [v[0] * (0.35 + Math.random() * 0.6) + d[0] * f * 2.4 + j() * 1.3, v[1] * 0.3 + Math.abs(d[1] * f * 2.6) + 1.2 + Math.random() * 5, d[2] * f * 4.5 + j() * 2.6],
        };
        pool.head = (pool.head + 1) % pool.items.length;
      }
      pool.dirty = true;
    },
    update(dt) {
      for (const pool of Object.values(pools)) {
        let moved = pool.dirty;
        pool.items.forEach((s, i) => {
          if (!s || s.rest) { if (pool.dirty) write(pool, i); return; }
          moved = true;
          s.v[1] -= G * dt;
          for (let k = 0; k < 3; k++) { s.p[k] += s.v[k] * dt; s.a[k] += s.w[k] * dt; }
          const gy = groundAt(s.p[0], s.p[2]) + s.r * 0.35;
          if (s.p[1] < gy) {
            s.p[1] = gy;
            if (Math.abs(s.v[1]) < 1.1) { s.rest = Math.hypot(s.v[0], s.v[2]) < 0.6; }
            s.v[1] = Math.abs(s.v[1]) * 0.34; s.v[0] *= 0.62; s.v[2] *= 0.62; for (let k = 0; k < 3; k++) s.w[k] *= 0.55;
          }
          write(pool, i);
        });
        if (moved) pool.mesh.thinInstanceBufferUpdated('matrix');
        pool.dirty = false;
      }
    },
    clear() { for (const pool of Object.values(pools)) { pool.items.fill(null); pool.dirty = true; } },
  };
}
