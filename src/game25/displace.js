// Displacement maps for the land: each region has its own height field, pushed into the mesh when the level is
// built. Baked, not done in a shader, so every facet gets a true normal and real shadows, and a phone pays nothing extra.
// Only scenery moves. The ride line and everything within reach of the wheels stays exactly where it was.
import { noise, fbm, ss, clamp01 } from './geo.js';

const ridge = (x, z) => 1 - Math.abs(2 * noise(x, z) - 1);              // sharp crests
const furrow = (az) => 1 - Math.abs(((az / 1.6) % 1) * 2 - 1);          // a ridge every 1.6 m; the mesh has a row on each crest and in each trough

// metres up or down at a point beside the road; z < 0 is the far side
const MAPS = {
  // wind-packed snow: long low drifts with a crest on the lee side
  himalaya: (x, z) => 0.95 * Math.pow(ridge(x * 0.028 + z * 0.045, z * 0.105 + 3), 1.8) + 0.07 * noise(x * 0.2, z * 0.3) - 0.34,
  // ploughed fields, broken into plots by low earth banks
  punjab: (x, z, az) => { const plot = noise(Math.floor(x / 34) * 7.7, z < 0 ? 1 : 5), bank = Math.max(0, 1 - Math.abs(((x / 34) % 1 + 1) % 1 - 0.5) * 34 / 0.9); return plot > 0.3 ? 0.13 * furrow(az) - 0.06 + 0.15 * clamp01(bank) : 0.1 * noise(x * 0.3, z * 0.3) + 0.15 * clamp01(bank); },
  tamil: (x, z, az) => { const row = Math.max(0, 1 - Math.abs(((x / 13) % 1 + 1) % 1 - 0.5) * 13 / 0.8), rim = Math.max(0, 1 - Math.abs(((az / 6.4) % 1 + 1) % 1 - 0.5) * 6.4 / 0.8); return 0.2 * Math.max(row, rim) - 0.05 + 0.05 * noise(x * 0.4, z * 0.4); },   // paddy, held in by bunds
  // rubble and spoil at the edge of town
  city: (x, z) => 0.5 * ss(fbm(x * 0.11 + 3, z * 0.16), 0.56, 0.72) + 0.09 * noise(x * 0.5, z * 0.5) - 0.06,
  // badlands: rain has cut channels down every slope
  chambal: (x, z) => { const w = (noise(x * 0.05, z * 0.09) - 0.5) * 9, a = ridge(x * 0.095 + w * 0.1, z * 0.022 + 4), b = ridge(x * 0.23 + w * 0.12, z * 0.05 + 17); return -1.15 * Math.pow(a, 3.2) - 0.42 * Math.pow(b, 3) + 0.3; },
  // forest floor: roots, hummocks, old termite mounds
  satpura: (x, z) => 0.42 * fbm(x * 0.21, z * 0.27) + 0.45 * Math.pow(noise(x * 0.16 + 31, z * 0.2), 5) - 0.24,
  // sheet rock breaking through in steps
  telangana: (x, z) => { const h = fbm(x * 0.07 + 11, z * 0.1) * 5; return 0.3 * (Math.floor(h) + ss(h - Math.floor(h), 0.7, 0.95)) - 0.62 + 0.06 * noise(x * 0.6, z * 0.6); },
  // blown sand: ripples riding on low dunes
  cape: (x, z) => 0.4 * fbm(x * 0.07, z * 0.13) + 0.1 * ridge(x * 0.12 + z * 0.3, z * 0.05) - 0.24,
};
MAPS.ghats = (x, z) => 0.5 * fbm(x * 0.17, z * 0.2) + 0.24 * ridge(x * 0.12, z * 0.21) - 0.34;
MAPS.pune = (x, z) => 0.7 * MAPS.telangana(x, z) + 0.06; MAPS.kaas = (x, z) => 0.8 * MAPS.telangana(x + 70, z);
MAPS.valley = (x, z) => 0.75 * MAPS.satpura(x, z); MAPS.creeks = MAPS.cape;

// ploughing and drifts are long, ordered shapes: loose mesh points would crumple them
export const ORDER = { punjab: 1, tamil: 1, himalaya: 0.8, cape: 0.4, city: 0.6, satpura: 0.5 };
// the road's edge and the verge keep still; full relief a few metres out, fading again where the eye can't use it
export function reliefAt(id, x, z) {
  const az = Math.abs(z), k = ss(az, 3.9, 6.2) * (1 - 0.5 * ss(az, 34, 80));
  return k ? k * (MAPS[id] || MAPS.cape)(x, z, az) : 0;
}
// a cutting in rock: buttresses standing in and out, and ledges where harder beds stop the slope
export const buttress = (x) => (ridge(x * 0.115, 7) - 0.5) * 1.5 + (noise(x * 0.4, 21) - 0.5) * 0.7;
export function ledges(t, x) {
  const n = 3, q = t * n + (noise(x * 0.09, 40) - 0.5) * 0.5, f = Math.floor(q), step = (f + ss(q - f, 0.35, 0.8)) / n;
  return t <= 0 ? 0 : t >= 1 ? 1 : clamp01(t * 0.25 + step * 0.75) * ss(t, 0, 0.12);
}
// the surface of the road, never above the line the wheels follow: wheel tracks, old patches, broken bitumen
export function roadRelief(x, z, rough) {
  const lane = Math.min(Math.abs(Math.abs(z) - 1.25), 0.75) / 0.75, track = 1 - lane * lane;
  const free = ss(Math.abs(z), 0.12, 0.6) * (1 - ss(Math.abs(z), 2.1, 2.3));     // the painted lines stay on the surface
  return -free * ((rough ? 0.035 : 0.016) * track + (rough ? 0.06 : 0.022) * Math.pow(noise(x * 0.55 + 5, z * 0.9 + 3), 2));
}
