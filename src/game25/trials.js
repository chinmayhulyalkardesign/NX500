// Trials ride rules: the bike can loop out, bog down, land badly and be destroyed.
// Pure simulation (no rendering, no sound) so it can be tested by scripted riders.
// A leg opts in with `rules: 'trials'`; every other leg keeps the original physics.
const G = 12;
export const TUNE = {
  HOP: 3.4,            // m/s added by Space
  TILT: 2.5,           // rad/s when the rider leans in the air
  TILT_GAS: 1.15,      // rad/s of nose-up from an open throttle in the air
  CLEAN: 0.20,         // rad off the ground's angle that still counts as clean
  CRASH: 0.58,         // rad off that destroys the bike
  BOOST: 2.0,          // m/s for a clean landing, a little more for each in a row
  LOOP: 0.95,          // rad of wheelie that goes over backwards
  RESPAWN_V: 13,
};
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function createTrials(L, bike, on) {
  const { profile, surfaceAt, waterAt } = L;
  Object.assign(bike, { tilt: 0, lift: 0, liftV: 0, spin: 0, dead: false, airT: 0, chain: 0, landing: null });

  const back = (x) => (profile(x) - profile(x - 0.5)) / 0.5;
  const ahead = (x) => (profile(x + 0.9) - profile(x)) / 0.9;
  const mid = (x) => (profile(x + 0.35) - profile(x - 0.35)) / 0.7;

  // where the current jump comes down, and how long that takes
  function predict() {
    let x = bike.x, y = bike.y, vy = bike.vy, t = 0;
    const h = 1 / 60;
    while (t < 5) {
      t += h; x += bike.vx * h; vy -= G * h; y += vy * h;
      if (y <= profile(x)) break;
    }
    const w = waterAt(x), bad = !!(w && w.type === 'gap' && profile(x) < w.surfaceY - 0.15);
    return { x, y: profile(x), t, angle: Math.atan(ahead(x)), bad };
  }
  function crash(reason) {
    if (bike.dead) return;
    bike.dead = true; bike.chain = 0;
    on.crash(reason);
  }
  function launch(vx, vy) {
    bike.grounded = false; bike.vx = vx; bike.vy = vy; bike.airT = 0; bike.tilt = 0;
    bike.pitch += bike.lift; bike.lift = 0; bike.liftV = 0; bike.spin = 0; bike.bump = 0;
    bike.landing = predict(); bike.airTotal = bike.landing.t;
    on.launch();
  }
  function reset() { Object.assign(bike, { tilt: 0, lift: 0, liftV: 0, spin: 0, dead: false, airT: 0, chain: 0, landing: null }); }

  // assist: the finish ride-off steers itself and cannot fail
  function step(dt, input, jump, assist = false) {
    if (bike.dead) return;
    const surf = surfaceAt(bike.x), wz = waterAt(bike.x);
    if (bike.grounded) {
      const s = mid(bike.x), cosA = 1 / Math.sqrt(1 + s * s), sinA = s * cosA;
      const gas = input.throttle ? 1 : 0;
      const lean = assist ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0);   // + is over the bars

      // wheelie: on a climb an open throttle lifts the front. Ease off, brake or lean to hold it.
      let tip = assist ? -8 : gas * 9 * (s - 0.09) - (1 - gas) * 7 - lean * (lean > 0 ? 6 : 2.2) - (input.brake ? 6 : 0);
      if (tip < 0 && bike.lift <= 0) { bike.liftV = 0; bike.lift = 0; } else {
        if (bike.liftV > 0 && tip < 0) bike.liftV -= bike.liftV * Math.min(1, dt * 5);
        bike.liftV += tip * dt; bike.lift = Math.max(0, bike.lift + bike.liftV * dt);
      }
      if (bike.lift > TUNE.LOOP) { crash('LOOPED OUT'); return; }

      // wheelspin: weight over the bars unloads the back tyre, and slick ground lets go sooner
      const slip = gas && surf.grip < 0.95 ? (lean > 0 ? 1.9 * (1.3 - surf.grip) : (s > 0.05 ? 0.25 * (1 - surf.grip) : 0)) : 0;
      bike.spin = clamp(bike.spin + (slip > 0 ? slip : -2.6) * dt, 0, 1);

      const top = surf.top * 0.8;
      let a = gas * surf.accel * (1 - 0.85 * bike.spin) * Math.max(0, 1 - bike.v / top);
      if (input.brake) a -= 13 * Math.sign(bike.v || 1);
      a -= G * sinA + surf.drag * 0.12 * bike.v;
      const v0 = bike.v;
      bike.v += a * dt;
      if (input.brake && v0 > 0 && bike.v < 0) bike.v = 0;
      if (bike.v < 0 && s < 0.02) bike.v = 0;
      bike.v = Math.max(bike.v, -4);

      // leave the ground when the ground genuinely falls away, not for every ripple
      const sb = back(bike.x), cb = 1 / Math.sqrt(1 + sb * sb), vx = bike.v * cb, vy = bike.v * sb * cb;
      const sep = (T) => bike.y + vy * T - G * T * T / 2 - profile(bike.x + vx * T);
      if (jump) { launch(vx, Math.max(0, vy) + TUNE.HOP); bike.y += 0.04; return; }
      if (bike.v > 1 && sep(0.22) > 0.3 && [0.012, 0.03, 0.06, 0.1].every((T) => sep(T) > 0.002)) { launch(vx, vy); return; }

      bike.x += bike.v * cosA * dt; bike.y = profile(bike.x);
      bike.pitch += (Math.atan(s) - bike.pitch) * Math.min(1, dt * 12);
      const bt = surf.bump > 0 && bike.v > 4 ? surf.bump * Math.sin(bike.x * 4.5) : 0;
      bike.bump += (bt - bike.bump) * Math.min(1, dt * 12);
      if (wz && wz.type === 'gap' && bike.y < wz.waterY) crash('INTO THE GORGE');
    } else {
      bike.airT += dt;
      bike.landing = predict();
      if (assist) bike.pitch += wrap(bike.landing.angle - bike.pitch) * Math.min(1, dt * 6);
      else {
        // W/A bring the nose up, S/D bring it down; a deliberate lean overrides the throttle
        const cmd = input.right || input.brake ? -TUNE.TILT : input.left ? TUNE.TILT : input.throttle ? TUNE.TILT_GAS : 0;
        bike.tilt += (cmd - bike.tilt) * Math.min(1, dt * 11);
        bike.pitch += bike.tilt * dt;
      }
      bike.vy -= G * dt; bike.x += bike.vx * dt; bike.y += bike.vy * dt;
      if (wz && wz.type === 'gap' && bike.y < wz.waterY) { crash('INTO THE GORGE'); return; }
      const gy = profile(bike.x);
      if (bike.y > gy) return;
      if (bike.airT < 0.1 && gy - bike.y < 0.2) { bike.y = gy; return; }     // brushing the lip on the way out is not a landing
      if (wz && wz.type === 'gap' && gy < wz.surfaceY - 0.15) { crash('CLIPPED THE EDGE'); return; }
      const ang = Math.atan(ahead(bike.x)), mis = wrap(bike.pitch - ang), off = Math.abs(mis);
      const impact = Math.max(0, bike.vx * Math.sin(ang) - bike.vy * Math.cos(ang));
      if (off > TUNE.CRASH && !assist) { crash(mis > 0 ? 'NOSE TOO HIGH' : 'NOSE TOO LOW'); return; }
      bike.y = gy; bike.grounded = true; bike.landing = null; bike.pitch = ang;
      bike.v = Math.max(0, bike.vx * Math.cos(ang) + bike.vy * Math.sin(ang));
      const air = bike.airT;
      let kind = 'small';
      if (air > 0.32) {
        if (off <= TUNE.CLEAN) { bike.chain++; bike.v += TUNE.BOOST + Math.min(3, bike.chain - 1) * 0.4; kind = 'clean'; }
        else { bike.chain = 0; bike.v *= off > 0.4 ? 0.6 : 0.78; bike.lift = mis > 0 ? Math.min(0.5, off * 0.8) : 0; bike.liftV = 0; kind = 'rough'; }
      }
      on.land(kind, impact, air);
    }
  }
  return { step, reset, crash, predict };
}
