// NUMB AND NUMBER: the length of India against the clock, on one life. The bike rolls along by
// itself; hold the gas to make up time, hop what the road throws at you.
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

export const NAME = 'NUMB AND NUMBER';
export const xPerKm = M_PER_KM;
const ramp = (km, a, b, full = 2600) => a + (b - a) * Math.min(1, km / full);
export const V_ROLL = 15, V_SLOW = 9, vMaxFor = (km) => ramp(km, 29, 34);      // m/s: hands off, braking, flat out
// each city resets the pressure: seconds allowed for the stretch to the next one
export const START_BONUS = 4, BANK = 6;
export const paceFor = (km) => ramp(km, 20.4, 23.2);
export const timeFor = (kmA, kmB) => (kmB - kmA) * M_PER_KM / paceFor(kmA);
export const cityAfter = (km) => CITIES.find((c) => c.km > km + 0.01) || CITIES[CITIES.length - 1];
// 24 hours from 06:00 to 06:00
export const clockAt = (km) => { const m = Math.round(6 * 60 + (km / TOTAL_KM) * 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
// 0 at night, 1 in daylight
export const daylightAt = (km) => { const h = 6 + (km / TOTAL_KM) * 24, s = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; return h < 12 ? 0.74 + 0.26 * s(h, 6, 7.6) : h < 24 ? 1 - s(h, 17.2, 19.8) : 0.78 * s(h, 28.0, 30); };
export const placeAt = (km) => CITIES.reduce((a, c) => (Math.abs(c.km - km) < Math.abs(a.km - km) ? c : a));
export function todaySeed() { const d = new Date(); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }

const G = 12;
export const K_HOP = 4.5;
// Numbness: holding the gas makes the rider numb. The view closes in from the edges and the hop gets
// weaker. A couple of seconds off the gas brings the feeling back, and so does clearing something.
// The weakest hop still clears everything on the road, with less room for error.
export const NUMB = { in: 7, inSouth: 5, out: 1.6, wake: 0.06, from: 0.35, hop: 0.17 };
export const numbStep = (n, dt, gas, km) => Math.min(1, Math.max(0, n + dt * (gas ? 1 / ramp(km, NUMB.in, NUMB.inSouth) : -1 / NUMB.out)));
export const numbFelt = (n) => { const t = Math.min(1, Math.max(0, (n - NUMB.from) / (1 - NUMB.from))); return t * t * (3 - 2 * t); };
export const hopFor = (n) => K_HOP * (1 - NUMB.hop * numbFelt(n));
// a tap this many seconds before a gap still counts: generous at first, strict by the south
export const earlyFor = (km, v) => v * ramp(km, 0.5, 0.28);
const FOUND = { himalaya: ['boulder', 'rubble', 'pothole', 'branch'], punjab: ['pothole', 'tyre', 'branch'], city: ['pothole', 'pothole', 'tyre'], chambal: ['boulder', 'pothole', 'rubble'], satpura: ['branch', 'pothole', 'boulder'], telangana: ['boulder', 'pothole', 'tyre'], tamil: ['pothole', 'branch', 'tyre'], cape: ['pothole', 'boulder', 'branch'] };
const SIZE = { pothole: [1.2, 2.6, 0.1, 0.1], boulder: [1.0, 1.5, 0.52, 0.64], rubble: [1.6, 2.8, 0.42, 0.6], branch: [0.5, 0.9, 0.4, 0.55], tyre: [0.7, 1.2, 0.3, 0.42] };
const SURF = { himalaya: ['wet_tarmac', 'broken'], punjab: ['tarmac', 'gravel'], city: ['tarmac', 'tarmac'], chambal: ['broken', 'gravel'], satpura: ['wet_tarmac', 'gravel'], telangana: ['tarmac', 'broken'], tamil: ['tarmac', 'gravel'], cape: ['tarmac', 'sand'] };

// x0, y0: where the previous stage ended
export function makeStage(i, seed, x0 = -180, y0 = 0) {
  const st = STAGES[i], rng = mulberry32((seed * 31 + i * 7919) >>> 0), total = Math.round((st.km1 - st.km0) * M_PER_KM);
  const segs = i ? [{ type: 'biome', id: STAGES[i - 1].biome }] : [{ type: 'biome', id: st.biome }];
  let len = 0, surf = SURF[i ? STAGES[i - 1].biome : st.biome][0], sinceKick = 2, y = y0;
  const add = (s) => { segs.push({ surface: surf, ...s }); len += s.len || 0; y += (s.rise || 0) - (s.drop || 0); };
  add({ type: 'flat', len: i ? 34 : 70 });
  if (i) { segs.push({ type: 'biome', id: st.biome }); surf = SURF[st.biome][0]; }
  while (len < total - 74) {
    const km = st.km0 + len / M_PER_KM, hard = Math.min(1, km / 2600);
    if (rng() < 0.25) surf = SURF[st.biome][rng() < 0.6 ? 0 : 1];
    // open road: long at first, shrinking. Hills stay gentle enough to keep the wheels down flat out.
    const rest = Math.round((15 + rng() * 38) * (1 - 0.4 * hard)) + 6;
    if (rng() < 0.5) {
      const L = Math.max(36, rest), k = Math.min(4.5, L * L * 0.0011) * (0.6 + rng() * 0.4), up = y > 9 ? false : y < -9 ? true : rng() < 0.5;
      add(up ? { type: 'climb', len: L, rise: k } : { type: 'descent', len: L, drop: k }); add({ type: 'flat', len: 8 });
    } else add({ type: 'flat', len: rest });
    const thing = () => {
      const kind = FOUND[st.biome][Math.floor(rng() * FOUND[st.biome].length)], [w0, w1, h0, h1] = SIZE[kind], big = 0.25 + 0.75 * hard;
      add({ type: 'obstacle', kind, w: w0 + (w1 - w0) * rng() * big, h: h0 + (h1 - h0) * rng() * big });
    };
    const gap = () => add({ type: 'gap', len: Math.round(7 + rng() * 1.5), pit: 3.2 + rng() * 3 });
    if (sinceKick > 6 && rng() < 0.3) { add({ type: 'ramp', len: 10, rise: 1.3 }); add({ type: 'gap', len: 16, pit: 7 }); add({ type: 'flat', len: 46 }); sinceKick = 0; continue; }
    sinceKick++;
    // pairs and triples: the room between two hazards is worked out from where a flat-out jump lands.
    // Early on there is always time to land, look and tap again; by the south you have to ease off first.
    const vm = vMaxFor(km), slack = 0.40 - 0.46 * Math.min(1, Math.max(0, (km - 400) / 900));
    const room = (afterGap) => Math.max(afterGap ? 26 : 19, Math.round((afterGap ? 0.9 * vm - 2 : 0.54 * vm) + slack * vm + rng() * 5));
    let n = 1; if (km > 330 && rng() < 0.28 + 0.4 * hard) n++; if (n === 2 && rng() < 0.3 * hard) n++;
    while (n--) { const g = rng() >= 0.72; if (g) gap(); else thing(); const last = segs[segs.length - 1]; add({ type: 'flat', len: Math.max(12, room(g) - (g ? last.len : 0) - (n ? 0 : 12)) }); }
  }
  surf = SURF[st.biome][0];
  add({ type: 'flat', len: Math.max(30, total - len) });
  segs.push({ type: 'finish' });
  return { id: 'k2k', segments: segs, stage: i, x0, y0 };
}

export const LEG_K2K = { id: 'k2k', name: NAME, subtitle: 'SRINAGAR TO KANYAKUMARI', rules: 'trials', timeLimit: 0, medal: { gold: 0, silver: 0 }, bgm: { src: '/audio/bgm-full.mp3', rate: 1.0, volume: 0.30 }, segments: [] };
