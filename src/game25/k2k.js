// K2K: Kashmir to Kanyakumari in one day, on one life. The gas is automatic; one tap hops.
// The road is generated from the date, so everybody rides the same one each day.
import { mulberry32 } from './geo.js';

// approximate road distances from Srinagar along the NH 44 corridor, scaled to the ~3,600 km that
// riders report for the real trip
export const CITIES = [['Srinagar', 0], ['Banihal', 100], ['Jammu', 260], ['Pathankot', 365], ['Jalandhar', 480], ['Ludhiana', 540], ['Ambala', 655], ['Panipat', 770], ['Delhi', 860], ['Mathura', 1010], ['Agra', 1065], ['Gwalior', 1185], ['Jhansi', 1290], ['Sagar', 1490], ['Seoni', 1725], ['Nagpur', 1855], ['Adilabad', 2050], ['Nizamabad', 2185], ['Hyderabad', 2355], ['Kurnool', 2570], ['Anantapur', 2715], ['Bengaluru', 2930], ['Krishnagiri', 3020], ['Salem', 3130], ['Dindigul', 3295], ['Madurai', 3360], ['Tirunelveli', 3520], ['Kanyakumari', 3613]]
  .map(([name, km]) => ({ name, km }));
export const TOTAL_KM = 3613;
const M_PER_KM = 2.5;                        // metres of track for each kilometre on the clock

// one stage of scenery per stretch; each ends in the city it is named after
export const STAGES = [
  { to: 'Jammu', biome: 'himalaya', line: 'Down from the valley' }, { to: 'Ludhiana', biome: 'punjab', line: 'Wheat to the horizon' },
  { to: 'Delhi', biome: 'city', line: 'Into the smog' }, { to: 'Gwalior', biome: 'chambal', line: 'The Chambal ravines' },
  { to: 'Sagar', biome: 'chambal', line: 'Bundelkhand' }, { to: 'Nagpur', biome: 'satpura', line: 'Forest before dark' },
  { to: 'Hyderabad', biome: 'telangana', line: 'Boulders and dusk' }, { to: 'Anantapur', biome: 'telangana', line: 'The long night' },
  { to: 'Bengaluru', biome: 'city', line: 'City lights' }, { to: 'Salem', biome: 'satpura', line: 'Down the plateau' },
  { to: 'Madurai', biome: 'tamil', line: 'Temple country' }, { to: 'Kanyakumari', biome: 'cape', line: 'Land runs out at sunrise' },
].map((s) => ({ ...s, km1: CITIES.find((c) => c.name === s.to).km }));
STAGES.forEach((s, i) => { s.km0 = i ? STAGES[i - 1].km1 : 0; s.from = i ? STAGES[i - 1].to : 'Srinagar'; });

export const cruiseFor = (km) => 19 + 9 * Math.min(1, km / 3200);
// 24 hours from 06:00 to 06:00
export const clockAt = (km) => { const m = Math.round(6 * 60 + (km / TOTAL_KM) * 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
// 0 at night, 1 in daylight
export const daylightAt = (km) => { const h = 6 + (km / TOTAL_KM) * 24, s = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; return h < 12 ? 0.74 + 0.26 * s(h, 6, 7.6) : h < 24 ? 1 - s(h, 17.2, 19.8) : 0.78 * s(h, 28.0, 30); };
export const placeAt = (km) => CITIES.reduce((a, c) => (Math.abs(c.km - km) < Math.abs(a.km - km) ? c : a));
export function todaySeed() { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }

const G = 12;
export const K_HOP = 5.2, REACT = { early: 24, late: 8.5 };   // metres before a gap in which a tap counts, first stage to last
export const earlyFor = (km) => REACT.early + (REACT.late - REACT.early) * Math.min(1, km / 3000);
const HAZARD = { himalaya: 'rocks', punjab: 'bale', city: 'barrier', chambal: 'rocks', satpura: 'log', telangana: 'rocks', tamil: 'crate', cape: 'crate' };
const SURF = { himalaya: ['wet_tarmac', 'broken'], punjab: ['tarmac', 'gravel'], city: ['tarmac', 'tarmac'], chambal: ['broken', 'gravel'], satpura: ['wet_tarmac', 'gravel'], telangana: ['tarmac', 'broken'], tamil: ['tarmac', 'gravel'], cape: ['tarmac', 'sand'] };

export function makeStage(i, seed) {
  const st = STAGES[i], rng = mulberry32((seed * 31 + i * 7919) >>> 0), total = (st.km1 - st.km0) * M_PER_KM;
  const segs = [{ type: 'biome', id: st.biome }];
  let len = 0, surf = SURF[st.biome][0], sinceKick = 1;
  const add = (s) => { segs.push({ surface: surf, ...s }); len += s.len || 0; };
  add({ type: 'flat', len: i ? 34 : 64 });
  while (len < total - 95) {
    const km = st.km0 + len / M_PER_KM, v = cruiseFor(km), hop = v * (2 * K_HOP / G), hard = Math.min(1, km / 3000), r = rng();
    if (rng() < 0.22) surf = SURF[st.biome][rng() < 0.6 ? 0 : 1];
    // rest: rolling ground, always gentle enough that the wheels stay down
    const rest = v * (1.95 - 1.3 * hard) * (0.8 + rng() * 0.5);
    if (rng() < 0.55) {
      const L = Math.max(34, Math.round(rest * 0.8)), rise = Math.min(5, L * L * 0.0022 * (20 / v) ** 2) * (0.6 + rng() * 0.4), up = rng() < 0.5;
      add(up ? { type: 'climb', len: L, rise } : { type: 'descent', len: L, drop: rise }); add({ type: 'flat', len: 12 });
    } else add({ type: 'flat', len: Math.round(rest) + 8 });
    const block = () => add({ type: 'obstacle', kind: HAZARD[st.biome], h: 0.55 + rng() * 0.2 * hard, w: 0.9 + rng() * 1.1 * hard });
    const gap = () => { const n = Math.round(hop * (0.44 + 0.2 * hard * rng())); add({ type: 'gap', len: Math.max(8, n), pit: 3.2 + rng() * 3 }); };
    if (sinceKick > 5 && r < 0.4) { add({ type: 'ramp', len: 10, rise: 1.3 }); add({ type: 'gap', len: Math.round(v * 1.08), pit: 7 }); add({ type: 'flat', len: Math.round(v * 0.95) }); sinceKick = 0; continue; }
    sinceKick++;
    if (r < 0.56) block(); else gap();
    // pairs: land, breathe, go again
    if (rng() < 0.08 + 0.42 * hard) { add({ type: 'flat', len: Math.round(hop + v * (0.75 - 0.3 * hard)) }); if (rng() < 0.6) block(); else gap(); }
    add({ type: 'flat', len: Math.round(hop * 0.9) });
  }
  surf = SURF[st.biome][0];
  add({ type: 'flat', len: Math.max(60, Math.round(total - len)) });
  segs.push({ type: 'finish' });
  return { id: 'k2k', segments: segs, stage: i };
}

export const LEG_K2K = { id: 'k2k', name: 'K2K', subtitle: 'KASHMIR TO KANYAKUMARI · ONE DAY · ONE LIFE', rules: 'trials', timeLimit: 0, medal: { gold: 0, silver: 0 }, bgm: { src: '/audio/bgm-full.mp3', rate: 1.0, volume: 0.30 }, segments: [] };
