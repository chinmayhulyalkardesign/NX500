// Leg data and track maths. Everything visual lives in world.js.

// ---------- surface types: grip (climb/landing), drag (momentum sap), bump (chatter), accel, top ----------
export const SURFACES = {
  tarmac: { grip: 1.0, drag: 0.35, bump: 0.0, accel: 7.5, top: 38, shade: 1.0 },
  gravel: { grip: 0.72, drag: 0.7, bump: 0.045, accel: 6.6, top: 34, shade: 0.95 },
  broken: { grip: 0.85, drag: 0.6, bump: 0.11, accel: 7.0, top: 34, shade: 0.92 },
  sand: { grip: 0.55, drag: 1.7, bump: 0.02, accel: 5.4, top: 27, shade: 1.03 },
  mud: { grip: 0.42, drag: 1.25, bump: 0.03, accel: 5.0, top: 25, shade: 0.86 },
  wet_tarmac: { grip: 0.78, drag: 0.4, bump: 0.0, accel: 7.0, top: 36, shade: 0.88 },
  wood: { grip: 0.9, drag: 0.4, bump: 0.02, accel: 7.2, top: 36, shade: 0.9 },
  water: { grip: 0.5, drag: 4.0, bump: 0.0, accel: 3.0, top: 22, shade: 0.8 },
};

// ---------- the water-crossing leg (Konkan creeks & backwaters) ----------
export const LEG_CREEKS = {
  id: 'creeks',
  rules: 'trials', hop: 5,   // its gaps have no ramp before them, so the hop is higher
  name: 'CREEKS & BACKWATERS',
  subtitle: 'KONKAN COAST · TIME ATTACK',
  timeLimit: 44,          // plus 3 at each checkpoint
  medal: { gold: 31.5, silver: 37 },
  // its own clip cut from the uploaded synthwave track's loudest, brightest sustained
  // passage (105-123s of the source) — the coastal time-attack leg runs hottest and most urgent
  bgm: { src: '/audio/bgm-creeks.mp3', rate: 1.03, volume: 0.32 },
  segments: [
    { type: 'flat', len: 38, surface: 'tarmac' },        // start pad / run-up (extended)
    { type: 'rollers', len: 58, surface: 'gravel', amp: 0.3 },   // extended
    { type: 'climb', len: 20, surface: 'gravel', rise: 2.4 },
    { type: 'descent', len: 20, surface: 'gravel', drop: 3.4 },   // down to the creek
    { type: 'ford', len: 15, dip: 0.5 },                 // shallow creek — carry momentum to climb out
    { type: 'climb', len: 24, surface: 'gravel', rise: 3.8 },     // the climb-out (the momentum puzzle) —
                                                                   // a fast entry off the descent above can launch clean over
                                                                   // the old checkpoint spot and land right at the base of this
                                                                   // climb, so the gate now sits well past it instead
    { type: 'flat', len: 10, surface: 'tarmac' },        // clears the descent's high-speed landing zone before the gate
    { type: 'checkpoint', bonus: 3 },                    // rewards clearing the ford AND the climb-out together —
                                                          // 34m past the landing zone (verified with the real physics,
                                                          // not just the discontinuity heuristic, at a 30 m/s entry)
    { type: 'flat', len: 18, surface: 'tarmac' },
    { type: 'rollers', len: 44, surface: 'sand', amp: 0.3 },      // beach sand — drag (extended)
    { type: 'flat', len: 30, surface: 'gravel' },                 // gravel run-up (extended, flat lip — no ramp)
    { type: 'gap', len: 12, pit: 3.4 },                  // THE gap — smaller & more forgiving; Space-jump at the red line
    { type: 'checkpoint', bonus: 3 },                   // landing zone
    { type: 'flat', len: 28, surface: 'gravel', on: [[18, 'boulder']] },        // extended
    { type: 'flat', len: 38, surface: 'gravel', on: [[22, 'rubble']] },        // gravel road (was the plank bridge) (extended)
    { type: 'climb', len: 18, surface: 'gravel', rise: 2.8 },
    { type: 'descent', len: 16, surface: 'broken', drop: 2.4 },   // broken road down
    { type: 'ford', len: 13, dip: 0.45 },                // second creek
    { type: 'checkpoint', bonus: 3 },
    { type: 'climb', len: 20, surface: 'gravel', rise: 3.0 },
    { type: 'flat', len: 48, surface: 'tarmac', on: [[28, 'pothole']] },        // run to the line (extended)
    { type: 'finish' },
  ],
};

// ---------- the tutorial leg (Pune plateau) ----------
export const LEG_PUNE = {
  id: 'pune',
  rules: 'trials', hop: 5,
  name: 'PUNE PLATEAU',
  subtitle: 'DECCAN TABLELAND · TUTORIAL RUN',
  timeLimit: 64,          // generous vs. Creeks' 26s — this is the learn-the-controls leg
  medal: { gold: 25.5, silver: 30 },
  // its own clip cut from the track's quieter, pulsing opening (1-16s of the source) — bright
  // and straightforward, at the track's own natural pitch/tempo, matching a dry open tutorial run
  bgm: { src: '/audio/bgm-pune.mp3', rate: 1.0, volume: 0.30 },
  segments: [
    { type: 'flat', len: 34, surface: 'tarmac' },        // start pad / run-up (extended)
    { type: 'flat', len: 40, surface: 'tarmac', on: [[24, 'pothole']] },         // free straight — learn top speed (extended)
    { type: 'checkpoint', bonus: 5 },
    { type: 'rollers', len: 40, surface: 'gravel', amp: 0.24 },   // first gravel — gentle chatter/drag (extended)
    { type: 'climb', len: 20, surface: 'tarmac', rise: 2.6 },
    { type: 'descent', len: 18, surface: 'tarmac', drop: 2.6 },  // smooth grade, no launch — momentum feel
    { type: 'flat', len: 40, surface: 'gravel', on: [[24, 'tyre']] },          // extended
    { type: 'climb', len: 14, surface: 'tarmac', rise: 3.4 },    // short, steep — builds speed fast on full-grip tarmac
    { type: 'descent', len: 10, surface: 'gravel', drop: 3.6 },  // the crest: launches, lands on gravel
    { type: 'flat', len: 30, surface: 'gravel' },          // recovery straight after the landing (extended)
    { type: 'rollers', len: 20, surface: 'gravel', amp: 0.24 },    // amp kept ≤0.4 — a rollers segment ending right at a
                                                            // checkpoint can launch off its own boundary discontinuity
    { type: 'flat', len: 14, surface: 'gravel' },          // buffer — absorbs the rollers/checkpoint handoff
    { type: 'checkpoint', bonus: 5 },                      // moved well clear of the crest's landing spread —
                                                            // 30m recovery + a full rollers section past the launch
    { type: 'climb', len: 12, surface: 'gravel', rise: 1.6 },     // second technical moment: a loose-surface climb —
    { type: 'descent', len: 10, surface: 'gravel', drop: 1.6 },   // too much throttle here spins the rear wheel, not launches it
    { type: 'flat', len: 20, surface: 'tarmac' },          // new: buffer after the second crest
    { type: 'rollers', len: 56, surface: 'gravel', amp: 0.24 },    // new: long gravel roller straight — third stretch of variety
    { type: 'climb', len: 16, surface: 'tarmac', rise: 2.0 },     // new: third technical moment — a gentler crest
    { type: 'descent', len: 14, surface: 'gravel', drop: 2.0 },   // new: launches again, lands well clear of the finish
    { type: 'flat', len: 46, surface: 'tarmac', on: [[30, 'branch']] },          // sprint to the line (extended)
    { type: 'finish' },
  ],
};

// ---------- into the Ghats (Tamhini) ----------
export const LEG_GHATS = {
  id: 'ghats',
  rules: 'trials',        // self-levelling jumps, a moving rider, crashes and instant restarts: see trials.js. Every ride uses these
  name: 'INTO THE GHATS',
  subtitle: 'TAMHINI · TIME ATTACK',
  timeLimit: 38,
  medal: { gold: 31, silver: 36 },   // measured: a clean run is about 29 s, each crash adds about 2.5 s
  // its own clip cut from the track's own breakdown (93-103s of the source) — the quietest
  // treble and most bass-forward stretch in the whole song, a real mood shift rather than a
  // trick; nudged slightly slower still and ducked a touch further back in the mix
  bgm: { src: '/audio/bgm-ghats.mp3', rate: 0.95, volume: 0.25 },
  segments: [
    { type: 'flat', len: 36, surface: 'tarmac' },
    { type: 'rollers', len: 20, surface: 'gravel', amp: 0.22 },
    // 1. first flight: a kicker onto a downslope, with nothing to fall into
    { type: 'ramp', len: 10, surface: 'wet_tarmac', rise: 1.3 },
    { type: 'descent', len: 26, surface: 'gravel', drop: 3.4 },
    { type: 'flat', len: 18, surface: 'gravel' },
    { type: 'checkpoint', bonus: 6 },
    // 2. the long grade up into the cloud
    { type: 'climb', len: 46, surface: 'wet_tarmac', rise: 8.6 },
    { type: 'flat', len: 12, surface: 'wet_tarmac', on: [[6, 'pothole']] },
    { type: 'checkpoint', bonus: 6 },
    // 3. first washout: gas alone falls just short, one press of Space clears it easily
    { type: 'flat', len: 24, surface: 'wet_tarmac' },
    { type: 'ramp', len: 9, surface: 'wet_tarmac', rise: 1.3 },
    { type: 'gap', len: 20, pit: 5, surface: 'gravel' },
    { type: 'flat', len: 8, surface: 'gravel' },
    { type: 'descent', len: 24, surface: 'gravel', drop: 3.6 },
    { type: 'flat', len: 20, surface: 'gravel' },
    { type: 'checkpoint', bonus: 6 },
    // 4. a steeper grade, then the wider washout
    { type: 'climb', len: 26, surface: 'wet_tarmac', rise: 5.2 },
    { type: 'flat', len: 24, surface: 'wet_tarmac', on: [[8, 'tyre']] },
    { type: 'ramp', len: 9, surface: 'wet_tarmac', rise: 1.4 },
    { type: 'gap', len: 21, pit: 7, surface: 'gravel' },
    { type: 'flat', len: 12, surface: 'gravel' },
    { type: 'climb', len: 26, surface: 'gravel', rise: 5.0 },
    { type: 'flat', len: 16, surface: 'wet_tarmac', on: [[8, 'branch']] },
    { type: 'checkpoint', bonus: 6 },
    // 5. off the top: the biggest air of the leg, down onto a steep far side
    { type: 'flat', len: 14, surface: 'wet_tarmac' },
    { type: 'ramp', len: 10, surface: 'wet_tarmac', rise: 1.7 },
    { type: 'descent', len: 44, surface: 'gravel', drop: 11 },
    { type: 'flat', len: 60, surface: 'tarmac', on: [[38, 'pothole']] },
    { type: 'finish' },
  ],
};

// the original, gentler Ghats track, kept for the Full Run
const GHATS_CLASSIC = [
    { type: 'flat', len: 34, surface: 'tarmac' },          // start pad (extended)
    { type: 'rollers', len: 20, surface: 'gravel', amp: 0.24 },   // kept under the natural-launch threshold even at speed —
    { type: 'checkpoint', bonus: 6 },                            // a checkpoint sits right after it, must stay grounded
    { type: 'climb', len: 46, surface: 'wet_tarmac', rise: 7.5 },   // the long grade — carry momentum or wheelspin stalls you
    { type: 'flat', len: 24, surface: 'wet_tarmac', on: [[12, 'pothole']] },        // a brief false summit — no descent yet, keep climbing pressure on (extended)
    { type: 'checkpoint', bonus: 6 },
    { type: 'climb', len: 20, surface: 'wet_tarmac', rise: 3.0 },   // second, shorter pitch — compounds on an already-tired line
    { type: 'descent', len: 22, surface: 'gravel', drop: 3.2 },     // gentle way down off the ridge — no launch, just a breather
    { type: 'flat', len: 26, surface: 'gravel', on: [[16, 'tyre']] },           // new: the valley floor — a real breather before the next climb
    { type: 'rollers', len: 18, surface: 'gravel', amp: 0.24 },
    { type: 'flat', len: 16, surface: 'gravel' },       // absorbs the rollers' end-of-segment height discontinuity
    { type: 'checkpoint', bonus: 6 },                    // before the checkpoint gate, same fix class as the Pune bug
    { type: 'climb', len: 24, surface: 'wet_tarmac', rise: 4.2 },   // final pitch — wet grip when you're already gassed
    { type: 'descent', len: 22, surface: 'wet_tarmac', drop: 3.0 },   // new: over the top and down the far side — no launch, still wet
    { type: 'rollers', len: 26, surface: 'gravel', amp: 0.24 },        // new: the descent settles into loose gravel switchbacks
    { type: 'flat', len: 46, surface: 'tarmac', on: [[26, 'rubble']] },            // the road dries out — sprint to the line (extended)
    { type: 'finish' },
  ];

// ---------- down into the valley (Mulshi) ----------
export const LEG_VALLEY = {
  id: 'valley',
  rules: 'trials', hop: 5,
  name: 'MULSHI VALLEY',
  subtitle: 'KONKAN FOOTHILLS · TIME ATTACK',
  timeLimit: 36,
  medal: { gold: 34, silver: 40 },
  // its own clip cut from the track's sustained warm mid-section (32-48s of the source) —
  // steady and flowing rather than pulsing (Pune) or brooding (Ghats), matching the lush valley
  bgm: { src: '/audio/bgm-valley.mp3', rate: 1.0, volume: 0.30 },
  segments: [
    { type: 'flat', len: 36, surface: 'tarmac' },          // carrying speed down off the ghat's summit
    { type: 'descent', len: 20, surface: 'gravel', drop: 3.0 },   // dropping into the valley
    { type: 'flat', len: 62, surface: 'gravel', on: [[44, 'rubble']] },          // buffer — absorbs the descent before the gate; sized against
                                                            // a real top-speed (34 m/s, gravel's actual cap) physics trace,
                                                            // not just the discontinuity heuristic that originally cleared
                                                            // this at 22m — that heuristic underestimated the real launch
    { type: 'checkpoint', bonus: 6 },
    { type: 'rollers', len: 54, surface: 'mud', amp: 0.24 },       // first taste of mud — sustained low-grip chatter, not a single wet pitch
    { type: 'climb', len: 18, surface: 'mud', rise: 2.2 },        // mud climb — grip 0.42 bites far harder than the Ghats' wet_tarmac ever did
    { type: 'flat', len: 40, surface: 'mud', on: [[22, 'pothole']] },              // the control test continues — a long straight that never lets grip return
    { type: 'checkpoint', bonus: 6 },
    { type: 'ford', len: 18, dip: 0.4 },                    // a backwater channel — wide and slow, not a rushing creek
    { type: 'flat', len: 32, surface: 'gravel' },           // regroup on the far bank — then the ground falls away
    { type: 'bridge', len: 12, gorge: 6.2 },                // first span — the deck stays level while a real gorge opens up beneath it
    { type: 'gap', len: 14, pit: 6.2 },                     // the bridge's missing middle — the deepest jump in the game, straight into the gorge
    { type: 'bridge', len: 12, gorge: 6.2 },                // second span, back onto solid decking
    { type: 'flat', len: 28, surface: 'gravel' },
    { type: 'checkpoint', bonus: 6 },
    { type: 'climb', len: 14, surface: 'gravel', rise: 2.0 },     // short climb back out of the valley — a breather, no mud left
    { type: 'flat', len: 60, surface: 'tarmac', on: [[32, 'branch']] },           // the road firms back to tarmac — sprint to the line
    { type: 'finish' },
  ],
};

// ---------- off the tableland toward the coast (Kaas) ----------
export const LEG_KAAS = {
  id: 'kaas',
  rules: 'trials', hop: 5,
  name: 'KAAS PLATEAU',
  subtitle: 'THE LONG DESCENT · TIME ATTACK',
  timeLimit: 32,
  medal: { gold: 24.5, silver: 29 },
  segments: [
    { type: 'flat', len: 44, surface: 'tarmac' },          // open tableland — fast, exposed, long sightlines
    { type: 'flat', len: 40, surface: 'broken', on: [[22, 'pothole']] },          // chattery laterite rock (broken's own bump), minor speed bleed —
                                                            // flat, not rollers, since a checkpoint follows right after
    { type: 'checkpoint', bonus: 5 },
    { type: 'climb', len: 14, surface: 'broken', rise: 1.5 },    // the true edge of the plateau — sets up the crest
    { type: 'descent', len: 16, surface: 'broken', drop: 7.0 },  // THE big launch — off the tableland's edge
    { type: 'flat', len: 60, surface: 'broken', on: [[50, 'boulder']] },          // landing zone + recovery, well clear of the next gate
    { type: 'descent', len: 24, surface: 'broken', drop: 3.0 },  // the descent continues, gentler — no second launch
    { type: 'checkpoint', bonus: 5 },
    { type: 'flat', len: 30, surface: 'sand' },            // dusty foot of the plateau — drag, redder soil
    { type: 'rollers', len: 44, surface: 'sand', amp: 0.24 },
    { type: 'flat', len: 34, surface: 'gravel', on: [[20, 'rubble']] },          // firming up — first palms, foreshadowing the coast
    { type: 'checkpoint', bonus: 5 },
    { type: 'climb', len: 14, surface: 'gravel', rise: 2.0 },    // a small counter-rise before the sprint
    { type: 'flat', len: 60, surface: 'tarmac', on: [[34, 'tyre']] },          // the road firms back to tarmac — sprint to the line
    { type: 'finish' },
  ],
};

// ---------- the full run: every leg back to back, one continuous time attack ----------
// pure concatenation — each leg's own segments (minus its trailing finish, replaced with a
// checkpoint) feed straight into the next. Every leg happens to end on a flat segment right
// before its finish line, and flat carries zero discontinuity risk regardless of what follows,
// so each leg's own internal checkpoint-safety work (verified with the real physics elsewhere
// in this file's history) carries over through the seams without needing new terrain.
function chainLegs(...legs) {
  const segments = [];
  legs.forEach((leg, i) => {
    segments.push({ type: 'biome', id: leg.id });   // the scenery changes with the journey
    const last = leg.segments[leg.segments.length - 1];
    segments.push(...(last.type === 'finish' ? leg.segments.slice(0, -1) : leg.segments));
    if (i < legs.length - 1) segments.push({ type: 'checkpoint', bonus: 5 });
  });
  segments.push({ type: 'finish' });
  return segments;
}

export const LEG_FULL = {
  id: 'full',
  rules: 'trials', hop: 5,
  name: 'FULL RUN',
  subtitle: 'PUNE TO KAAS · THE COMPLETE RUN',
  timeLimit: 84,           // plus the checkpoints: 160 s in all. A clean run is about 88 s
  medal: { gold: 95.5, silver: 113 },   // measured, like every medal here: a clean run plus about 8%, and about 28%
  bgm: { src: '/audio/bgm-full.mp3', rate: 1.0, volume: 0.30 },   // a dedicated track (196s — longer than the run itself, so it rarely even needs to loop), fade baked in for a clean loop point on runs that do outlast it
  segments: chainLegs(LEG_PUNE, { ...LEG_GHATS, segments: GHATS_CLASSIC }, LEG_VALLEY, LEG_KAAS),
};

const DX = 0.5;
// things lying in the road on the single rides: [length, height]. `on: [[metres in, kind]]` puts one on a flat stretch.
// Low enough for every ride's hop, and never where a jump comes down or right after a restart point.
const THING = { pothole: [1.5, 0.1], tyre: [0.9, 0.34], branch: [0.7, 0.42], boulder: [1.1, 0.54], rubble: [1.9, 0.46] };
function smooth(t) { return t * t * (3 - 2 * t); }

export function computeLevel(leg) {
  const startX = leg.x0 ?? -180;       // a stage of a longer road starts where the last one ended
  const heights = [], surfAt = [];
  const waterZones = [], checkpoints = [], obstacles = [], patches = [], marks = { palms: [], boats: [], bridges: [] };
  const biomes = [];
  let x = startX, baseY = leg.y0 ?? 0, finishX = null;
  const emit = (y, surf) => { heights.push(y); surfAt.push(surf); x += DX; };

  for (const s of leg.segments) {
    const n = s.len ? Math.round(s.len / DX) : 0;
    const surf = s.surface || 'tarmac';
    if (s.type === 'biome') { biomes.push({ x0: x, id: s.id }); continue; }
    if (s.type === 'checkpoint') { checkpoints.push({ x, bonus: s.bonus ?? 10 }); continue; }
    if (s.type === 'obstacle') { obstacles.push({ x, kind: s.kind, w: s.w, h: s.h, ...(s.kind === 'rockfall' ? { jit: s.jit, z: -10.5, spin: 0 } : s.kind === 'buffalo' ? { z: -6, spin: 0 } : {}) }); continue; }
    if (s.type === 'finish') { finishX = x; continue; }
    for (const [d, kind] of s.on || []) obstacles.push({ x: x + d, kind, w: THING[kind][0], h: THING[kind][1] });
    if (s.weather) patches.push({ kind: s.weather, x0: x, x1: x + n * DX });
    if (s.type === 'flat') { for (let i = 0; i < n; i++) emit(baseY, surf); }
    else if (s.type === 'rollers') { const a = s.amp ?? 0.7; for (let i = 0; i < n; i++) emit(baseY + a * Math.sin(i * DX * 0.5), surf); }
    else if (s.type === 'climb') { const r = s.rise; for (let i = 0; i < n; i++) emit(baseY + r * smooth(i / n), surf); baseY += r; }
    else if (s.type === 'descent') { const r = -(s.drop ?? 3); for (let i = 0; i < n; i++) emit(baseY + r * smooth(i / n), surf); baseY += r; }
    else if (s.type === 'ramp') { const r = s.rise ?? 2; for (let i = 0; i < n; i++) { const t = i / n; emit(baseY + r * t * t, surf); } baseY += r; }
    else if (s.type === 'bridge') { const x0 = x; for (let i = 0; i < n; i++) emit(baseY, 'wood'); marks.bridges.push({ x0, x1: x, y: baseY, gorge: s.gorge ?? 0 }); }
    else if (s.type === 'ford') {
      const x0 = x, dip = s.dip ?? 0.4;
      for (let i = 0; i < n; i++) { const t = i / n; emit(baseY - dip * Math.sin(Math.PI * t), 'water'); }
      waterZones.push({ x0, x1: x, type: 'ford', waterY: baseY - 0.1, surfaceY: baseY });
      marks.palms.push({ x0: x0 - 4, x1: x + 4 });
    }
    else if (s.type === 'gap') {
      const x0 = x, pit = s.pit ?? 3, lip = 2, edge = 3;
      const floor = Math.max(1, n - 2 * lip - 2 * edge);
      for (let i = 0; i < lip; i++) emit(baseY, surf);
      for (let i = 0; i < edge; i++) emit(baseY - pit * ((i + 1) / edge), 'water');
      for (let i = 0; i < floor; i++) emit(baseY - pit, 'water');
      for (let i = 0; i < edge; i++) emit(baseY - pit * (1 - (i + 1) / edge), surf);
      for (let i = 0; i < lip; i++) emit(baseY, surf);
      waterZones.push({ x0, x1: x, type: 'gap', waterY: baseY - pit + 0.35, surfaceY: baseY });
      marks.palms.push({ x0: x0 - 3, x1: x + 3 });
    }
  }

  const H = Float32Array.from(heights);
  const N = H.length;
  const profile = (qx) => {
    const fi = (qx - startX) / DX;
    if (fi <= 0) return H[0] ?? 0;
    if (fi >= N - 1) return H[N - 1] ?? 0;
    const i = Math.floor(fi), f = fi - i;
    return H[i] * (1 - f) + H[i + 1] * f;
  };
  const slopeAt = (qx) => (profile(qx + 0.35) - profile(qx - 0.35)) / 0.7;
  const surfaceAt = (qx) => {
    const i = Math.round((qx - startX) / DX);
    return SURFACES[surfAt[Math.max(0, Math.min(surfAt.length - 1, i))]] || SURFACES.tarmac;
  };
  const surfNameAt = (qx) => surfAt[Math.max(0, Math.min(surfAt.length - 1, Math.round((qx - startX) / DX)))];
  const waterAt = (qx) => waterZones.find((w) => qx >= w.x0 && qx <= w.x1) || null;

  if (!biomes.length) biomes.push({ x0: startX, id: leg.id });

  return { biomes, startX, finishX, profile, slopeAt, surfaceAt, waterAt, waterZones, checkpoints, obstacles, patches, marks, surfNameAt };
}
