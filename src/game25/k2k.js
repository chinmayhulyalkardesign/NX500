// NUMB AND NUMBER: the length of India against the clock, on one life. The bike rolls along by
// itself; hold the gas to make up time, hop what the road throws at you.
// The road is generated from the date, so everybody rides the same one each day.
import { mulberry32, noise } from './geo.js';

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
export const paceFor = (km) => ramp(km, 19.6, 22.1);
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
// a tap this many seconds before a gap still counts: generous at first, strict by the south
export const earlyFor = (km, v) => v * ramp(km, 0.5, 0.28);
const FOUND = { himalaya: ['boulder', 'rubble', 'pothole', 'branch'], punjab: ['pothole', 'tyre', 'branch'], city: ['pothole', 'pothole', 'tyre'], chambal: ['boulder', 'pothole', 'rubble'], satpura: ['branch', 'pothole', 'boulder'], telangana: ['boulder', 'pothole', 'tyre'], tamil: ['pothole', 'branch', 'tyre'], cape: ['pothole', 'boulder', 'branch'] };
const SIZE = { pothole: [1.2, 2.6, 0.1, 0.1], boulder: [1.0, 1.5, 0.52, 0.64], rubble: [1.6, 2.8, 0.42, 0.6], branch: [0.5, 0.9, 0.4, 0.55], tyre: [0.7, 1.2, 0.3, 0.42] };
// Unmarked speed breakers, where people live beside the road: fine at rolling speed. Faster, the first one
// throws you, and being thrown twice in a row ends the ride. A long, well-timed hop clears a set of three.
export const HUMP = { v: 18, up: 2.6, keep: 0.78, gap: 8, w: 1.3, h: 0.17 };
const BREAKERS = { punjab: 0.3, city: 0.3, chambal: 0.22, telangana: 0.22, tamil: 0.32, cape: 0.25 };
// Shooting stones: a rock comes down the slope and crosses the road at about the moment you get there.
// Jump it, or brake and let it go by. It starts where the hillside above the road is steep.
const ROCKS = { himalaya: 0.75, satpura: 0.22 };
export const ROCK_Z0 = -10.5, ROCK_Z1 = 9, ROCK_SEE = 1.9;
export function rollRock(o, bike, dt) {
  if (!o.vz) {
    const d = o.x - bike.x, v = Math.max(12, bike.grounded ? bike.v : bike.vx);
    if (d <= 0 || d > v * ROCK_SEE) return false;
    o.vz = -ROCK_Z0 / (d / v + o.jit); return true;
  }
  if (o.z < ROCK_Z1) { const k = o.z > 4 ? Math.max(0.15, 1 - (o.z - 4) / 5.5) : 1; o.z = Math.min(ROCK_Z1, o.z + o.vz * k * dt); o.spin += o.vz * k * dt / 0.42; }
  return false;
}
export const resetRock = (o) => { o.vz = 0; o.z = o.kind === 'buffalo' ? HERD_Z0 : ROCK_Z0; o.spin = 0; };
// Two things a jump cannot solve, so that every shape ahead is first a question: jump, stay down, or slow down?
// A banyan leaning over the road, its hanging roots at helmet height: ride under it. Hop, and it takes the rider's head.
const BOUGHS = { punjab: 0.14, chambal: 0.08, satpura: 0.3, telangana: 0.1, tamil: 0.26 };
export const BOUGH_H = 2.15;                   // underside. Seated he is 1.7 m tall: 0.3 m of air is too much
// A buffalo walking across, too tall to jump. It sets off when the bike is HERD.see away and has the lane to itself
// from about 1.3 to 2.7 s later. Flat out meets it; rolling, or easing off in time, lets it go by.
const HERD_RATE = { punjab: 0.18, chambal: 0.2, satpura: 0.1, telangana: 0.18, tamil: 0.2 };
export const HERD_Z0 = -6, HERD = { see: 64, v: 2.2, lane: 1.5, at: 2.0 };
const NEWS_KM = 380;                           // neither is met before Punjab
export function walkHerd(o, bike, dt) {
  if (!o.vz) { const d = o.x - bike.x; if (d <= 0 || d > HERD.see) return false; o.vz = HERD.v; o.z = -HERD.v * HERD.at; return true; }
  if (o.z < 9) { o.z = Math.min(9, o.z + o.vz * dt); o.spin += o.vz * dt; }
  return false;
}
// Weather: stretches with nothing to dodge, where the only mistake is to jump. The bike slows by itself.
// In wind a jump is caught by the gust; on snow the wheels go from under you when you land.
// km: roughly where on the route it is found. Winter: snow on the climb to Banihal, wind off the plains, wind
// at the wind farms of Anantapur, and in the gap before Kanyakumari.
const WEATHER = { 0: [['snow', 58, 84]], 1: [['wind', 395, 80]], 3: [['wind', 1035, 90]], 7: [['wind', 2560, 90]], 11: [['wind', 3380, 85], ['wind', 3465, 85]] };
export const PATCH_IN = 6;                    // metres into a patch where a late tap is forgiven
export const gustAt = (x) => { const s = 0.5 + 0.5 * Math.sin(x * 0.21) * Math.cos(x * 0.083 + 1); return 0.35 + 0.65 * s; };
// [speed the bike heads for, how fast it gets there]
export function weatherPace(p, x, gas, brake) {
  if (brake) return [7, 2.2];
  if (p.kind === 'snow') return [gas ? 12.5 : 10, 1.8];
  return [(gas ? 16 : 12.5) - 4.5 * gustAt(x), 1.9];
}
export const patchAt = (list, x) => list.find((p) => x >= p.x0 && x < p.x1) || null;
// the countdown runs slower in weather, because so does everything else
export const PATCH_CLOCK = 0.58;
const steep = (x) => noise(x * 0.028 + 5) > 0.54;          // matches the cuttings in world.js
const SURF = { himalaya: ['wet_tarmac', 'broken'], punjab: ['tarmac', 'gravel'], city: ['tarmac', 'tarmac'], chambal: ['broken', 'gravel'], satpura: ['wet_tarmac', 'gravel'], telangana: ['tarmac', 'broken'], tamil: ['tarmac', 'gravel'], cape: ['tarmac', 'sand'] };

// x0, y0: where the previous stage ended
export function makeStage(i, seed, x0 = -180, y0 = 0) {
  const st = STAGES[i], rng = mulberry32((seed * 31 + i * 7919) >>> 0), total = Math.round((st.km1 - st.km0) * M_PER_KM);
  const segs = i ? [{ type: 'biome', id: STAGES[i - 1].biome }] : [{ type: 'biome', id: st.biome }];
  let len = 0, surf = SURF[i ? STAGES[i - 1].biome : st.biome][0], sinceKick = 2, y = y0, sky = [...(WEATHER[i] || [])], met = i !== 1;      // Punjab always opens with a single speed breaker, to learn on
  const add = (s) => { segs.push({ surface: surf, ...s }); len += s.len || 0; y += (s.rise || 0) - (s.drop || 0); };
  add({ type: 'flat', len: i ? 34 : 70 });
  if (i) { segs.push({ type: 'biome', id: st.biome }); surf = SURF[st.biome][0]; }
  while (len < total - 74) {
    const km = st.km0 + len / M_PER_KM, hard = Math.min(1, km / 2600);
    if (sky.length && km >= sky[0][1] && len < total - 74 - sky[0][2] - 40) {
      const [kind, , L] = sky.shift(), was = surf; surf = SURF[st.biome][0];
      add({ type: 'flat', len: 22 }); add({ type: 'flat', len: L, weather: kind }); add({ type: 'flat', len: 26 }); surf = was; continue;
    }
    if (rng() < 0.25) surf = SURF[st.biome][rng() < 0.6 ? 0 : 1];
    // open road: long at first, shrinking. Hills stay gentle enough to keep the wheels down flat out.
    const rest = Math.round((15 + rng() * 38) * (1 - 0.5 * hard)) + 6;
    if (rng() < 0.5) {
      const L = Math.max(36, rest), k = Math.min(4.5, L * L * 0.0011) * (0.6 + rng() * 0.4), up = y > 9 ? false : y < -9 ? true : rng() < 0.5;
      add(up ? { type: 'climb', len: L, rise: k } : { type: 'descent', len: L, drop: k }); add({ type: 'flat', len: 8 });
    } else add({ type: 'flat', len: rest });
    // speed breakers come alone, with room to see them, brake, and recover
    const px = x0 + len;
    if (BREAKERS[st.biome] && (rng() < BREAKERS[st.biome] || (!met && len > 60))) {
      add({ type: 'flat', len: 14 }); const n = met && km > 480 && rng() < 0.3 + 0.35 * hard ? 3 : 1; met = true;
      for (let k = 0; k < n; k++) { if (k) add({ type: 'flat', len: HUMP.gap }); add({ type: 'obstacle', kind: 'breaker', w: HUMP.w, h: HUMP.h }); }
      add({ type: 'flat', len: 34 }); sinceKick++; continue;
    }
    if (ROCKS[st.biome] && km > 45 && len > 60 && (st.biome === 'satpura' || steep(px + 8)) && rng() < ROCKS[st.biome]) {
      add({ type: 'flat', len: 8 }); add({ type: 'obstacle', kind: 'rockfall', w: 0.9, h: 0.62, jit: -0.1 + rng() * 0.22 }); add({ type: 'flat', len: 26 }); sinceKick++; continue;
    }
    // these come on top of the usual hazards, not instead of them: something to jump follows soon after
    if (km > NEWS_KM && len < total - 190) {
      const pick = rng(), b = BOUGHS[st.biome] || 0, h = HERD_RATE[st.biome] || 0;
      if (pick < b) { add({ type: 'flat', len: Math.round(0.34 * vMaxFor(km)) }); add({ type: 'obstacle', kind: 'bough', w: 2.6, h: BOUGH_H }); add({ type: 'flat', len: Math.round(24 - 5 * hard) }); }
      else if (pick < b + h) { add({ type: 'flat', len: 30 }); add({ type: 'obstacle', kind: 'buffalo', w: 1.1, h: 1.45 }); add({ type: 'flat', len: Math.round(26 - 6 * hard) }); }
    }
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
    let n = 1; if (km > 330 && rng() < 0.4 + 0.36 * hard) n++; if (n === 2 && rng() < 0.3 * hard) n++;
    while (n--) { const g = rng() >= 0.72; if (g) gap(); else thing(); const last = segs[segs.length - 1]; add({ type: 'flat', len: Math.max(12, room(g) - (g ? last.len : 0) - (n ? 0 : 12)) }); }
  }
  surf = SURF[st.biome][0];
  add({ type: 'flat', len: Math.max(30, total - len) });
  segs.push({ type: 'finish' });
  return { id: 'k2k', segments: segs, stage: i, x0, y0 };
}

export const LEG_K2K = { id: 'k2k', name: NAME, subtitle: 'SRINAGAR TO KANYAKUMARI', rules: 'trials', timeLimit: 0, medal: { gold: 0, silver: 0 }, bgm: { src: '/audio/bgm-full.mp3', rate: 1.0, volume: 0.30 }, segments: [] };
