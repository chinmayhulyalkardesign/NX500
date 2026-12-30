// The rider model has no skeleton, so this builds a small one: hands stay on the bars and feet
// on the pegs while hips, torso and head move between them.
import { Skeleton, Bone, Matrix, VertexBuffer } from '@babylonjs/core';
import { ss } from './geo.js';

const GRIP = [0.21, 1.10], HIP = [-0.29, 0.89], NECK = [-0.09, 1.36];
const SIT = -0.006;          // settled into the foam
const REST = { x: 0, y: SIT, lean: 0, head: 0 };

export function createRiderRig(mesh, scene) {
  const p = mesh.getVerticesData(VertexBuffer.PositionKind), n = p.length / 3;
  const ix = new Float32Array(n * 4), wt = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = p[i * 3], y = p[i * 3 + 1];
    ix.set([0, 1, 2, 3], i * 4);
    const hand = 1 - ss(Math.hypot(x - GRIP[0], y - GRIP[1]), 0.10, 0.42), foot = 1 - ss(y, 0.50, 0.90);
    const hold = Math.max(hand, foot), free = 1 - hold;
    const head = ss(y + x * 0.5, 1.29, 1.39), torso = ss(y, 0.90, 1.22);
    wt.set([hold, free * (1 - head) * (1 - torso), free * (1 - head) * torso, free * head], i * 4);
  }
  mesh.setVerticesData(VertexBuffer.MatricesIndicesKind, ix); mesh.setVerticesData(VertexBuffer.MatricesWeightsKind, wt);
  const sk = new Skeleton('rider', 'rider', scene);
  const bone = (name, parent = null) => new Bone(name, sk, parent, Matrix.Identity());
  bone('hold');   // index 0: fixed to the bike
  const hips = bone('hips'), torso = bone('torso', hips), head = bone('head', torso);
  mesh.skeleton = sk; mesh.numBoneInfluencers = 4; mesh.alwaysSelectAsActiveMesh = true;

  const about = (pivot, a) => Matrix.Translation(-pivot[0], -pivot[1], 0).multiply(Matrix.RotationZ(a)).multiply(Matrix.Translation(pivot[0], pivot[1], 0));
  const set = (b, m) => b.updateMatrix(m, false, true);
  const pose = { ...REST }, vel = { x: 0, y: 0, lean: 0, head: 0 };
  let hit = 0;
  return {
    impact(v) { hit = Math.min(1.5, hit + v); },
    // each value is a damped spring, so the body lags and settles instead of snapping
    update(dt, s) {
      hit *= Math.exp(-dt * 7);
      let t;
      if (s.air) {
        // light on the pegs, not stood up: knees bent, hips back, chest low over the tank, eyes on the landing.
        // Weight goes back a little on the way up and forward on the way down
        const up = Math.max(-1, Math.min(1, s.pitch * 2));
        t = { x: -0.04 - up * 0.04, y: 0.085, lean: -0.16 + up * 0.10, head: 0.10 - s.pitch * 0.5 };
      } else {
        const climb = Math.max(0, s.slope);
        t = { x: climb * 0.35 - s.brake * 0.05, y: SIT + s.rough * 0.05 - s.crouch * 0.09, lean: -climb * 0.9 - s.crouch * 0.22 - s.speed * 0.16 + s.brake * 0.14, head: -s.pitch * 0.35 + s.speed * 0.10 };
      }
      t.y -= hit * 0.17; t.lean -= hit * 0.26; t.head += hit * 0.15;
      const h = Math.min(dt, 1 / 30);
      for (const k of Object.keys(pose)) { vel[k] += ((t[k] - pose[k]) * 190 - vel[k] * 21) * h; pose[k] += vel[k] * h; }
      set(hips, Matrix.Translation(pose.x, pose.y, 0));
      set(torso, about(HIP, pose.lean));
      set(head, about(NECK, pose.head - pose.lean * 0.6));
    },
    snap() { Object.assign(pose, REST); for (const k of Object.keys(vel)) vel[k] = 0; hit = 0; },
    pose,
  };
}
