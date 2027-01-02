// Ride rules for legs with `rules: 'trials'`: hold the gas, enjoy the road, hop the washouts.
// The bike levels itself in the air, so the only way to crash is to miss a gap.
// Pure simulation (no rendering, no sound) so it can be tested by scripted riders.
import { HUMP, HERD, PATCH_IN, patchAt } from './k2k.js';
const G = 12;
const BIKE_HALF = 0.35;   // rough half-width of bike+rider, for lateral (steer-dodge) clearance checks
export const TUNE = {
  HOP: 3.6,            // m/s added by Space
  EARLY: 26,           // m before a gap where a press counts: the rider crouches, then springs at the lip
  BUFFER: 0.22,        // s before landing in which a tap is kept for the landing
  LATE: 0.2,           // s after leaving the lip where a press still counts
  HELP: 2,             // misses at one gap before the bike hops it by itself
  RUNUP: 40,           // m before a missed gap where the bike comes back
  RESPAWN_V: 17,
  SWERVE: 1.1,         // m either side of center the rider can steer — a subtle dodge, not a lane change
  STEER_EASE: 7,       // how briskly bike.z eases toward the steered target (same idiom as the pitch ease below)
};
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createTrials(L, bike, on) {
  // read through L every time: the endless mode swaps the level underneath
  const profile = (x) => L.profile(x), surfaceAt = (x) => L.surfaceAt(x), waterAt = (x) => L.waterAt(x);
  const mode = { hop: TUNE.HOP, early: TUNE.EARLY, help: TUNE.HELP, cruise: 0, rate: 1 };   // cruise > 0: the bike heads for this speed by itself
  const misses = new Map();
  const fresh = () => ({ dead: false, airT: 0, airTotal: 0, landing: null, hopped: false, queued: false, again: 0, thrown: 0, tip: null, tipT: 0, z: 0 });
  Object.assign(bike, fresh());

  const back = (x) => (profile(x) - profile(x - 0.5)) / 0.5;
  const ahead = (x) => (profile(x + 0.9) - profile(x)) / 0.9;
  const mid = (x) => (profile(x + 0.35) - profile(x - 0.35)) / 0.7;
  const nextGap = (x) => L.waterZones.find((w) => w.type === 'gap' && w.x0 > x - 1);
  const blockedBefore = (x, to) => L.obstacles.some((o) => o.x > x - 1 && o.x < to);
  const hitObstacle = () => L.obstacles.find((o) => (o.kind === 'breaker' || (o.kind === 'rockfall' && Math.abs(o.z - bike.z) > 0.95) || (o.kind === 'buffalo' && Math.abs(o.z - bike.z) > HERD.lane) ? false : o.kind === 'bough' ? !bike.grounded && Math.abs(o.x - bike.x) < o.w / 2 && bike.y - profile(bike.x) > 0.3 : o.kind === 'pothole' ? Math.abs(o.x - bike.x) < o.w / 2 - 0.05 && bike.y - profile(bike.x) < 0.1 && Math.abs((o.z || 0) - bike.z) < o.w / 2 + BIKE_HALF : Math.abs(o.x - bike.x) < o.w / 2 + 0.4 && bike.y - profile(o.x) < o.h - 0.1 && Math.abs((o.z || 0) - bike.z) < o.w / 2 + BIKE_HALF));

  // where the current jump comes down, and how long that takes
  function predict() {
    let x = bike.x, y = bike.y, vy = bike.vy, t = 0;
    const h = 1 / 60;
    while (t < 5) { t += h; x += bike.vx * h; vy -= G * h; y += vy * h; if (y <= profile(x)) break; }
    return { x, y: profile(x), t, angle: Math.atan(ahead(x)) };
  }
  let hit = null;        // the thing in the road that ended the last attempt
  function crash(reason, o = null) { if (!bike.dead) { bike.dead = true; hit = o; const g = o || nextGap(bike.x - 25); if (g) misses.set(g, (misses.get(g) || 0) + 1); on.crash(reason); } }
  function launch(vx, vy, hopped) {
    Object.assign(bike, { grounded: false, vx, vy, airT: 0, bump: 0, hopped, queued: false });
    bike.landing = predict(); bike.airTotal = bike.landing.t;
    on.launch(hopped);
  }
  const reset = () => Object.assign(bike, fresh());
  const restart = () => { misses.clear(); reset(); };
  // back on the run-up to whatever was missed, already moving
  const respawnX = (lastCP) => {
    if (hit) { const x = hit.x - TUNE.RUNUP; return x > lastCP && !waterAt(x) && !waterAt(x + 8) && !blockedBefore(x, x + 16) ? x : lastCP; }
    const g = nextGap(bike.x - 25); return g && g.x0 - TUNE.RUNUP > lastCP && bike.x > g.x0 - 5 ? g.x0 - TUNE.RUNUP : lastCP;
  };

  function step(dt, input, jump) {
    if (bike.dead) return;
    bike.thrown = Math.max(0, bike.thrown - dt);
    // steer: subtle swerve either side of center, eased toward the target like the pitch below —
    // a lean, not a teleport. Live in both grounded and airborne states, same as a real dodge.
    const targetZ = Math.max(-1, Math.min(1, input.steer || 0)) * TUNE.SWERVE;
    bike.z += (targetZ - bike.z) * Math.min(1, dt * TUNE.STEER_EASE);
    // weather: jumping is the mistake
    const sky = L.patches ? patchAt(L.patches, bike.x) : null;
    if (sky && bike.x < sky.x0 + PATCH_IN) { jump = false; bike.again = 0; }
    if (bike.tip) {
      bike.tipT += dt;
      if (bike.grounded && bike.tip === 'snow' && bike.tipT > 0.5) { crash('SLIPPED'); return; }
      jump = false; bike.again = 0;
    } else if (sky && bike.grounded && (jump || bike.again > 0)) { bike.tip = sky.kind; bike.tipT = 0; }
    const surf = surfaceAt(bike.x), wz = waterAt(bike.x);
    const struck = hitObstacle(); if (struck) { crash(struck.kind === 'bough' ? 'BRANCH' : struck.kind === 'buffalo' ? 'BUFFALO' : 'SHATTERED', struck); return; }
    if (bike.grounded) {
      if (bike.again > 0) { jump = true; bike.again = 0; }
      const s = mid(bike.x), cosA = 1 / Math.sqrt(1 + s * s), sinA = s * cosA;
      let a = (input.throttle ? surf.accel : 0) * Math.max(0, 1 - bike.v / (surf.top * 0.8));
      if (input.brake) a -= 13 * Math.sign(bike.v || 1);
      a -= G * sinA + surf.drag * 0.12 * bike.v;
      if (mode.cruise) a = (mode.cruise - bike.v) * mode.rate;
      const v0 = bike.v;
      bike.v += a * dt;
      if (input.brake && v0 > 0 && bike.v < 0) bike.v = 0;
      if (bike.v < 0 && s < 0.02) bike.v = 0;
      bike.v = Math.max(bike.v, -4);

      const sb = back(bike.x), cb = 1 / Math.sqrt(1 + sb * sb), vx = bike.v * cb, vy = bike.v * sb * cb;
      // a press anywhere on the run-up is good: it is held and released where it is worth the most
      const helped = nextGap(bike.x);
      if (helped && misses.get(helped) >= mode.help && helped.x0 - bike.x < mode.early && helped.x0 > bike.x) bike.queued = true;
      if (jump) {
        const g = nextGap(bike.x), d = g ? g.x0 - bike.x : Infinity;
        if (d > 2 && d < mode.early && !blockedBefore(bike.x, g.x0)) { bike.queued = true; jump = false; }
      }
      if (mode.help < Infinity && L.obstacles.some((o) => misses.get(o) >= mode.help && o.x > bike.x && o.x - o.w / 2 - bike.x < bike.v * 0.24 + 0.8)) jump = true;      // missed twice: hopped for you
      if (bike.queued) { const g = nextGap(bike.x); if (!g || g.x0 - bike.x <= 2) jump = true; }
      if (jump) { launch(vx, Math.max(0, vy) + mode.hop, true); bike.x += vx * dt; bike.y += 0.02 + bike.vy * dt; return; }   // keep moving in the frame of the jump
      // leave the ground when the ground genuinely falls away, not for every ripple
      const sep = (T) => bike.y + vy * T - G * T * T / 2 - profile(bike.x + vx * T);
      if (bike.v > 1 && sep(0.22) > 0.3 && [0.012, 0.03, 0.06, 0.1].every((T) => sep(T) > 0.002)) { launch(vx, vy, false); bike.x += vx * dt; bike.y += vy * dt; return; }

      const xa = bike.x;
      bike.x += bike.v * cosA * dt; bike.y = profile(bike.x);
      const hump = L.obstacles.find((o) => o.kind === 'breaker' && o.x > xa && o.x <= bike.x);
      if (hump) {
        const fast = bike.v > HUMP.v; on.hump?.(fast);
        if (fast) {
          if (bike.thrown) { crash('THROWN'); return; }
          bike.v *= HUMP.keep; launch(bike.v * cb, Math.max(0, vy) + HUMP.up, true); bike.y += 0.02; bike.thrown = 1.5; return;
        }
      }
      bike.pitch += (Math.atan(s) - bike.pitch) * Math.min(1, dt * 12);
      const bt = surf.bump > 0 && bike.v > 4 ? surf.bump * Math.sin(bike.x * 4.5) : 0;
      bike.bump += (bt - bike.bump) * Math.min(1, dt * 12);
      if (wz && wz.type === 'gap' && bike.y < wz.surfaceY - 0.5) crash('MISSED THE JUMP');
      return;
    }
    bike.airT += dt;
    // a tap just before touchdown is remembered and used the moment the wheels are down
    if (jump && bike.airT > TUNE.LATE) bike.again = TUNE.BUFFER; else bike.again = Math.max(0, bike.again - dt);
    if (jump && !bike.hopped && bike.airT < TUNE.LATE) { bike.vy += mode.hop; bike.hopped = true; on.launch(true); bike.landing = predict(); bike.airTotal = bike.airT + bike.landing.t; }
    bike.landing = predict();
    // the bike flies along its own arc, then settles onto the angle of the ground it will meet
    const near = Math.min(1, Math.max(0, 1 - (bike.landing.t - 0.08) / 0.45));
    const want = Math.atan2(bike.vy, bike.vx) * 0.55 * (1 - near) + bike.landing.angle * near;
    bike.pitch += wrap(want - bike.pitch) * Math.min(1, dt * (5 + near * 9));
    bike.vy -= G * dt; bike.x += bike.vx * dt; bike.y += bike.vy * dt;
    const gy = profile(bike.x);
    if (wz && wz.type === 'gap' && gy < wz.surfaceY - 0.15) {
      if (bike.y < gy || bike.y < wz.surfaceY - 1.6) crash('MISSED THE JUMP');
      return;
    }
    if (bike.y > gy) return;
    if (bike.airT < 0.1 && gy - bike.y < 0.2) { bike.y = gy; return; }     // brushing the lip on the way out is not a landing
    const ang = Math.atan(ahead(bike.x)), impact = Math.max(0, bike.vx * Math.sin(ang) - bike.vy * Math.cos(ang));
    bike.y = gy; bike.grounded = true; bike.landing = null; bike.queued = false;
    bike.v = Math.max(0, bike.vx * Math.cos(ang) + bike.vy * Math.sin(ang));
    if (bike.tip === 'wind') { crash('BLOWN OVER'); return; }
    if (bike.tip) { bike.tipT = 0; on.slip?.(); }
    on.land(impact, bike.airT);
  }
  return { mode, step, reset, restart, crash, respawnX };
}
