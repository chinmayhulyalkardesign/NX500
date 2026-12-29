// How the bike rides its springs. A motorcycle is two halves held up at each end: the front on a telescopic fork,
// the back on a swingarm. Each wheel follows the ground under it, each end of the bike follows its wheel through
// a spring and a damper, and the weight moves forward under braking and back under power.
// This is only what is seen. Where the bike goes, and what ends a ride, is decided in trials.js.
import { TransformNode } from '@babylonjs/core';

// k: spring, c: damping (per unit of weight carried), travel: metres up from rest, droop: metres down
const FRONT = { k: 175, c: 11, travel: 0.15, droop: 0.055 };
const REAR = { k: 205, c: 12.5, travel: 0.13, droop: 0.055 };
const LEAN = [-0.4421, 0.8970];           // the way the fork slides: up and back along its own legs
const DIVE = 0.0042, SQUAT = 0.0026;      // metres of travel per m/s2 of braking and of power
const MAX_TILT = 0.062;                   // about 3.5 degrees: it should feel sprung, never tip

export function createSuspension(scene, model, { pivot, front, rear }) {
  const node = (name, parent, x = 0, y = 0) => { const n = new TransformNode(name, scene); n.parent = parent; n.position.set(x, y, 0); return n; };
  const sprung = node('sprung', model), fork = node('forkSlide', sprung), arm = node('swingarm', sprung, pivot[0], pivot[1]);
  const base = front[0] - rear[0], reach = pivot[0] - rear[0], rest = Math.atan2(rear[1] - pivot[1], reach), L = Math.hypot(reach, rear[1] - pivot[1]);
  // body: how far that end of the bike has moved. wheel: how far its wheel has. Both up from where they rest
  const F = { ...FRONT, body: 0, v: 0, wheel: 0 }, B = { ...REAR, body: 0, v: 0, wheel: 0 };
  let lastV = 0, push = 0, wasDown = true;

  function end(e, ground, down, load, h) {
    // the tyre is held to the road; off it, the wheel drops to the end of its travel
    const to = down ? ground : e.body - e.droop; e.wheel += (to - e.wheel) * (1 - Math.exp(-h * (down ? 70 : 16)));
    const squeeze = e.wheel - e.body;                                   // above zero: compressed
    let a = down ? e.k * (squeeze + load) - e.c * e.v : -e.k * 0.5 * e.body - e.c * 0.7 * e.v;
    if (down && squeeze > e.travel * 0.7) a += e.k * 5 * (squeeze - e.travel * 0.7);          // stiffer towards the end, as real springs are
    e.v += a * h; e.body += e.v * h;
    if (e.wheel - e.body > e.travel) { e.body = e.wheel - e.travel; e.v = Math.max(e.v, 0); }  // the stop
    if (down && e.body - e.wheel > e.droop) { e.body = e.wheel + e.droop; e.v = Math.min(e.v, 0); }
  }
  return {
    sprung, fork, arm,
    // ground(dx): height of the road under a point dx metres ahead of the bike's middle, measured from the line it rides on
    update(dt, { ground, down, v }) {
      if (dt <= 0) return;
      const pull = Math.max(-16, Math.min(9, down && wasDown ? (v - lastV) / dt : 0)); lastV = v; wasDown = down;
      push += (pull - push) * (1 - Math.exp(-dt * 9));
      const lf = push < 0 ? push * DIVE : push * SQUAT, lr = push < 0 ? -push * DIVE * 0.45 : -push * SQUAT * 1.1;
      const n = Math.min(6, Math.ceil(dt / 0.006)), h = Math.min(dt, 0.036) / n, clamp = (q) => Math.max(-0.07, Math.min(0.15, q));
      const gf = clamp(ground(front[0])), gr = clamp(ground(rear[0]));
      for (let i = 0; i < n; i++) { end(F, gf, down, lf, h); end(B, gr, down, lr, h); }
      let tilt = (F.body - B.body) / base; const over = Math.abs(tilt) - MAX_TILT;
      if (over > 0) { const s = Math.sign(tilt) * over * base / 2; F.body -= s; B.body += s; tilt = Math.sign(tilt) * MAX_TILT; }
      sprung.position.y = B.body - tilt * rear[0]; sprung.rotation.z = tilt;
      const c = (F.wheel - F.body) / LEAN[1]; fork.position.set(LEAN[0] * c, LEAN[1] * c, 0);
      // the wheel hangs behind the pivot, so it rises as the arm turns
      arm.rotation.z = rest - Math.asin(Math.max(-1, Math.min(1, (rear[1] - pivot[1] + B.wheel - B.body) / L)));
    },
    // a knock from the ride: both ends, metres per second, down is negative
    kick(f, r = f) { F.v += f; B.v += r; },
    reset() { for (const e of [F, B]) { e.body = e.v = e.wheel = 0; } push = 0; lastV = 0; wasDown = false; sprung.position.y = 0; sprung.rotation.z = 0; fork.position.set(0, 0, 0); arm.rotation.z = 0; },
    state: () => ({ front: F.wheel - F.body, rear: B.wheel - B.body, tilt: sprung.rotation.z, f: { ...F }, r: { ...B } }),
  };
}
