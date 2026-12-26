// The model's "wheel" parts also contain the fork, mudguard, caliper and swingarm, and their
// origins are off the axle. This separates the true tyre and rim so only they turn.
import { Mesh, VertexData } from '@babylonjs/core';

// axle centre, radius and half width, fitted to each tyre's contact arc in rider25.glb
const FIT = {
  F: { x: 0.0703, y: -0.0588, r: 0.3086, hz: 0.056 },
  R: { x: 0.0274, y: -0.0710, r: 0.3029, hz: 0.064 },
};

export function splitWheel(part, which, scene) {
  const { x: cx, y: cy, r, hz } = FIT[which], p = part.getVerticesData('position'), idx = part.getIndices();
  const turn = [], stay = [];
  for (let i = 0; i < idx.length; i += 3) {
    const t = [idx[i], idx[i + 1], idx[i + 2]];
    // the tread is slightly uneven, so allow more slack where there is no mudguard above it
    const inside = t.every((v) => Math.hypot(p[v * 3] - cx, p[v * 3 + 1] - cy) < r * (p[v * 3 + 1] < cy + r * 0.3 ? 1.07 : 1.015) && Math.abs(p[v * 3 + 2]) < hz);
    // slivers of torn tread around the front tyre belong to nothing: drop them
    if (!inside && which === 'F' && t.every((v) => p[v * 3 + 1] < cy + r * 0.3 && Math.hypot(p[v * 3] - cx, p[v * 3 + 1] - cy) > r * 0.97)) continue;
    (inside ? turn : stay).push(...t);
  }
  const wheel = new Mesh('tyre' + which, scene), vd = new VertexData(), map = new Map(), pos = [];
  vd.indices = turn.map((v) => { if (!map.has(v)) { map.set(v, pos.length / 3); pos.push(p[v * 3] - cx, p[v * 3 + 1] - cy, p[v * 3 + 2]); } return map.get(v); });
  vd.positions = pos; vd.applyToMesh(wheel);
  wheel.material = part.material; wheel.parent = part.parent;
  wheel.position.set(part.position.x + cx, part.position.y + cy, part.position.z);
  part.setIndices(stay);
  return wheel;
}
