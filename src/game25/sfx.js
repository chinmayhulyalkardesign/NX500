// Synthesised ride audio: surface under the tyres, wind, and every impact. No sample files.
// Music never passes through here: it plays at its own tempo and tone whatever the bike is doing.
export function createSfx(audioEngine) {
  const ctx = audioEngine?.audioContext;
  if (!ctx) return new Proxy({}, { get: () => () => {} });
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 5; comp.connect(ctx.destination);
  const out = ctx.createGain(); out.gain.value = 2.1; out.connect(comp);
  const world = ctx.destination;

  const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  const crackle = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);   // loose stones: sparse little knocks
  { const d = crackle.getChannelData(0); let e = 0, s = 0; for (let i = 0; i < d.length; i++) { if (Math.random() < 0.006) { e = 0.4 + Math.random() * 0.6; } s = (Math.random() * 2 - 1) * e; e *= 0.985; d[i] = s; } }
  const loop = (buf, type, freq, q) => {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = buf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    s.connect(f).connect(g).connect(world); s.start(); return { s, f, g };
  };
  const L = { road: loop(noise, 'lowpass', 260, 0.4), wet: loop(noise, 'highpass', 3600, 0.3), stones: loop(crackle, 'bandpass', 1500, 0.5), wind: loop(noise, 'bandpass', 520, 0.7) };
  const MIX = { tarmac: [0.30, 0, 0], wet_tarmac: [0.22, 0.075, 0], gravel: [0.24, 0.01, 0.6], broken: [0.34, 0, 0.5], sand: [0.2, 0.05, 0.05], mud: [0.34, 0.02, 0.04], wood: [0.45, 0, 0.15], water: [0.2, 0.14, 0] };
  const ease = (p, v, t = 0.05) => p.setTargetAtTime(v, ctx.currentTime, t);

  const tone = (f0, f1, dur, vol, { type = 'sine', at = 0, attack = 0.004 } = {}) => {
    const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(out); o.start(t); o.stop(t + dur + 0.05);
  };
  const hiss = (type, f0, f1, dur, vol, at = 0, q = 0.7) => {
    const t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  };
  const glass = (n, spread, vol, lo = 1900) => { for (let i = 0; i < n; i++) { const f = lo * Math.pow(2, Math.random() * 2.2); tone(f, f * 0.985, 0.10 + Math.random() * 0.45, vol * (0.3 + Math.random() * 0.7), { at: Math.pow(Math.random(), 1.8) * spread }); } };

  return {
    // called every frame with the state of the ride
    ride({ v, air, surface, on }) {
      const k = on ? Math.min(1, Math.abs(v) / 24) : 0, ground = air ? 0 : k, [r, w, c] = MIX[surface] || MIX.tarmac;
      ease(L.road.g.gain, r * ground); ease(L.wet.g.gain, w * ground); ease(L.stones.g.gain, c * Math.sqrt(ground));
      ease(L.road.f.frequency, 160 + 420 * k); ease(L.stones.s.playbackRate, 0.5 + k * 1.1);
      ease(L.wind.g.gain, on && air ? 0.05 + 0.13 * k : 0.05 * k, 0.09); ease(L.wind.f.frequency, 260 + 700 * k, 0.08);
    },
    hop() { hiss('bandpass', 500, 1300, 0.15, 0.4); tone(120, 190, 0.12, 0.25); },
    land(impact) { const k = Math.min(1, impact / 9); tone(115, 38, 0.16 + 0.1 * k, 0.25 + 0.45 * k); hiss('lowpass', 900, 180, 0.12, 0.16 + 0.22 * k); },
    crash() { tone(95, 26, 0.6, 0.8); hiss('lowpass', 5200, 240, 0.38, 0.5); hiss('highpass', 4200, 7600, 0.5, 0.15, 0.02); glass(34, 0.75, 0.085); },
    body() { tone(80, 34, 0.25, 0.4); hiss('highpass', 3000, 6000, 0.25, 0.12); glass(18, 0.4, 0.06, 1400); },
    respawn() { hiss('bandpass', 400, 3800, 0.18, 0.6, 0, 1.2); tone(330, 495, 0.12, 0.10); },
    // a vehicle going by: closer and faster is louder, long ones take longer
    pass(gap, speed, len) { const k = Math.min(1, speed / 45) * Math.max(0.15, 1 - gap / 5); if (k < 0.03) return; hiss('bandpass', 900 + speed * 22, 220, 0.22 + len / Math.max(14, speed), 0.75 * k, 0, 0.8); if (len > 5) tone(74, 46, 0.4, 0.4 * k); },
    // the musical horn of a goods carrier, or the thin beep of a car
    horn(kind) { const big = kind === 'truck' || kind === 'bus'; for (const [f, at] of big ? [[311, 0], [392, 0.17], [311, 0.34], [392, 0.51]] : [[520, 0], [520, 0.2]]) { tone(f, f, 0.15, 0.13, { type: 'sawtooth', at }); tone(f * 1.26, f * 1.26, 0.15, 0.09, { type: 'sawtooth', at }); } },
    checkpoint() { tone(523, 523, 0.3, 0.12); tone(784, 784, 0.5, 0.12, { at: 0.09 }); },
    count(go) { tone(go ? 880 : 440, go ? 880 : 440, go ? 0.5 : 0.14, 0.13); },
  };
}
