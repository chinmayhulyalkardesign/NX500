// Low-poly geometry builder: everything is flat-shaded triangles with a colour per face,
// batched into a handful of meshes so a dense landscape stays cheap to draw.
import { Mesh, VertexData } from '@babylonjs/core';

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const clamp01 = (v) => Math.min(1, Math.max(0, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export function ss(x, a, b) { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }

function hash(ix, iy) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// value noise, 0..1
export function noise(x, y = 0) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return lerp(lerp(hash(ix, iy), hash(ix + 1, iy), u), lerp(hash(ix, iy + 1), hash(ix + 1, iy + 1), u), v);
}
export const fbm = (x, y = 0) => noise(x, y) * 0.6 + noise(x * 2.1 + 7, y * 2.1 + 3) * 0.28 + noise(x * 4.3 + 1, y * 4.3 + 9) * 0.12;

const PHI = (1 + Math.sqrt(5)) / 2;
const ICO_V = [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]]
  .map((v) => { const l = Math.hypot(...v); return v.map((c) => c / l); });
const ICO_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];

// the same ball cut finer, for shapes whose surface is displaced
const FINE = (() => {
  const V = [...ICO_V], F = [], key = new Map();
  const mid = (a, b) => { const k = a < b ? a * 1000 + b : b * 1000 + a; if (!key.has(k)) { const m = V[a].map((c, i) => c + V[b][i]), l = Math.hypot(...m); V.push(m.map((c) => c / l)); key.set(k, V.length - 1); } return key.get(k); };
  for (const [a, b, c] of ICO_F) { const x = mid(a, b), y = mid(b, c), z = mid(c, a); F.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); }
  return { V, F };
})();

export class Geo {
  constructor(rng) { this.p = []; this.n = []; this.c = []; this.rng = rng; }

  // `from` is a point the face should look away from; omit it for ground (faces up)
  tri(a, b, c, col, from) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const out = from ? nx * ((a[0] + b[0] + c[0]) / 3 - from[0]) + ny * ((a[1] + b[1] + c[1]) / 3 - from[1]) + nz * ((a[2] + b[2] + c[2]) / 3 - from[2]) : ny;
    if (out < 0) { nx = -nx; ny = -ny; nz = -nz; }
    for (const v of [a, b, c]) { this.p.push(v[0], v[1], v[2]); this.n.push(nx, ny, nz); this.c.push(col[0], col[1], col[2], 1); }
  }
  quad(a, b, c, d, col, from) { this.tri(a, b, c, col, from); this.tri(a, c, d, col, from); }
  // slight value shift so neighbouring faces separate
  jit(col, amt = 0.05) { const k = 1 + (this.rng() - 0.5) * amt * 2; return [col[0] * k, col[1] * k, col[2] * k]; }

  box(x, y, z, w, h, d, col, yaw = 0, topScale = 1) {
    const c = Math.cos(yaw), s = Math.sin(yaw), V = [];
    for (const [sx, sy, sz] of [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]]) {
      const k = sy > 0 ? topScale : 1, lx = sx * w / 2 * k, lz = sz * d / 2 * k;
      V.push([x + lx * c - lz * s, y + sy * h / 2, z + lx * s + lz * c]);
    }
    for (const f of [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]) this.quad(V[f[0]], V[f[1]], V[f[2]], V[f[3]], col, [x, y, z]);
  }
  // tapered prism between two points: trunks, posts, wires, branches
  beam(a, b, r0, r1, col, seg = 4) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d) || 1, w = d.map((v) => v / l);
    const up = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let u = [w[1] * up[2] - w[2] * up[1], w[2] * up[0] - w[0] * up[2], w[0] * up[1] - w[1] * up[0]];
    const ul = Math.hypot(...u); u = u.map((v) => v / ul);
    const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const at = (p, r, i) => { const t = (i / seg) * Math.PI * 2 + 0.6, c = Math.cos(t) * r, s = Math.sin(t) * r; return [p[0] + u[0] * c + v[0] * s, p[1] + u[1] * c + v[1] * s, p[2] + u[2] * c + v[2] * s]; };
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
    for (let i = 0; i < seg; i++) this.quad(at(a, r0, i), at(a, r0, i + 1), at(b, r1, i + 1), at(b, r1, i), col, mid);
  }
  // faceted lump: rocks and foliage
  blob(x, y, z, rx, ry, rz, col, rough = 0.22, jit = 0.06) {
    const t = this.rng() * 6.28, c = Math.cos(t), s = Math.sin(t);
    const V = ICO_V.map((v) => { const k = 1 + (this.rng() - 0.5) * 2 * rough; return [x + (v[0] * c - v[2] * s) * rx * k, y + v[1] * ry * k, z + (v[0] * s + v[2] * c) * rz * k]; });
    for (const f of ICO_F) this.tri(V[f[0]], V[f[1]], V[f[2]], this.jit(col, jit), [x, y, z]);
  }

  // a ball with its surface pushed in and out. rock: split along flat planes. leaf: swells into clumps
  lump(x, y, z, rx, ry, rz, col, kind) {
    if (this.coarse || z < -20 || Math.max(rx, rz) < 0.45) return this.blob(x, y, z, rx, ry, rz, col, kind === 'rock' ? 0.24 : 0.16);
    const R = this.rng, s0 = R() * 90, t = R() * 6.28, ct = Math.cos(t), st = Math.sin(t), planes = [];
    if (kind === 'rock') for (let i = 0; i < 9; i++) { const a = R() * 6.283, u = R() * 1.7 - 0.7, w = Math.sqrt(Math.max(0, 1 - u * u)); planes.push([Math.cos(a) * w, u, Math.sin(a) * w, 0.7 + R() * 0.26]); }
    const P = FINE.V.map((v) => {
      let k;
      if (kind === 'rock') { k = 1.12; for (const p of planes) { const d = v[0] * p[0] + v[1] * p[1] + v[2] * p[2]; if (d > 0.05) k = Math.min(k, p[3] / d); } k *= 0.97 + 0.06 * R(); }
      else k = 0.80 + 0.36 * noise(v[0] * 1.9 + s0, v[1] * 1.9 + v[2] * 2.3) + 0.1 * R();
      return [x + (v[0] * ct - v[2] * st) * rx * k, y + v[1] * ry * k, z + (v[0] * st + v[2] * ct) * rz * k];
    });
    for (const f of FINE.F) this.tri(P[f[0]], P[f[1]], P[f[2]], this.jit(col, 0.05), [x, y, z]);
  }

  mesh(name, scene, material) {
    if (!this.p.length) return null;
    const m = new Mesh(name, scene), vd = new VertexData();
    vd.positions = new Float32Array(this.p); vd.normals = new Float32Array(this.n); vd.colors = new Float32Array(this.c);
    const n = this.p.length / 3, idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[i] = i;
    vd.indices = idx; vd.applyToMesh(m);
    m.material = material; m.isPickable = false; m.freezeWorldMatrix(); m.doNotSyncBoundingInfo = true;
    return m;
  }
}
