// The landscape. The ride line comes from computeLevel() and is never altered here: this file
// only decides what the player sees around it.
//
// Art rule: a near-white world built from value (light/dark), with only a hairline warm/cool
// tint per place. Red belongs to the bike, hazards, checkpoints and the finish.
import {
  Color3, Vector3, MeshBuilder, StandardMaterial, TransformNode, DynamicTexture, Texture,
} from '@babylonjs/core';
import { ROCK_Z0 } from './k2k.js';
import { airOf, breathe } from './air.js';
import { buildLayers } from './layers.js';
import { ORDER, reliefAt, buttress, ledges, roadRelief } from './displace.js';
import { computeLevel } from './level.js';
import { Geo, mulberry32, noise, fbm, ss, lerp, clamp01 } from './geo.js';

// ---------- the five places ----------
// back/front: how far the land rises behind / falls away before the road. wall: height of the
// rock cutting. ridge: skyline height per depth layer. Counts are per 100 m of track.
const BIOMES = {
  // dry Deccan tableland: flat-topped trap hills, a hill fort, thorn trees, pylons
  pune: { tint: [1.0, 0.985, 0.95], ground: 0.90, rock: 0.62, leaf: 0.55, fog: [60, 330], back: 2.5, front: 2.2, relief: 2.4, wall: 0, terrace: 0, lake: 0,
    ridge: [11, 21, 27, 33], shape: 'mesa', acacia: 9, tree: 1, palm: 0, bamboo: 0, rocks: 12, bush: 14, grass: 60, huts: 0.9, temple: 0.35, turbines: 0, parapet: 0, falls: 0, mist: 0.15 },
  // Tamhini: road cut into the cliff, painted parapet stones, forest, waterfalls, cloud
  ghats: { tint: [0.965, 0.985, 1.0], ground: 0.86, rock: 0.56, leaf: 0.42, fog: [24, 170], back: 4, front: 9, relief: 5, wall: 6, terrace: 0, lake: 0,
    ridge: [20, 38, 56, 74], shape: 'ghat', acacia: 0, tree: 30, palm: 0, bamboo: 3, rocks: 9, bush: 34, grass: 60, huts: 0, temple: 0, turbines: 0, parapet: 1, falls: 1.1, mist: 1 },
  // Mulshi: reservoir below the road, paddy terraces, bamboo, wooded hills
  valley: { tint: [0.97, 1.0, 0.965], ground: 0.86, rock: 0.56, leaf: 0.46, fog: [45, 260], back: 1.5, front: 4, relief: 2.2, wall: 0, terrace: 1, lake: 1,
    ridge: [17, 31, 43, 52], shape: 'hill', acacia: 0, tree: 17, palm: 3, bamboo: 9, rocks: 7, bush: 26, grass: 90, huts: 1.2, temple: 0.2, turbines: 0, parapet: 0, falls: 0, mist: 0.6 },
  // Kaas: bare laterite tableland in flower, wind farm, plateaus falling away below eye level
  kaas: { tint: [1.0, 0.975, 0.955], ground: 0.88, rock: 0.58, leaf: 0.56, fog: [70, 360], back: 0.6, front: 7, relief: 1.3, wall: 0, terrace: 0, lake: 0,
    ridge: [5, 13, 22, 28], shape: 'mesa', acacia: 1.5, tree: 1, palm: 0, bamboo: 0, rocks: 24, bush: 5, grass: 330, huts: 0, temple: 0, turbines: 1.3, parapet: 0, falls: 0, mist: 0.35 },
  // Konkan: coconut palms, backwater opening to the sea, boats, jetties, low headlands
  creeks: { tint: [0.985, 0.995, 1.0], ground: 0.91, rock: 0.60, leaf: 0.45, fog: [70, 380], back: 0.6, front: 1.8, relief: 1.2, wall: 0, terrace: 0, lake: 1,
    ridge: [0, 9, 15, 19], shape: 'head', acacia: 0, tree: 3, palm: 20, bamboo: 0, rocks: 9, bush: 16, grass: 60, huts: 2.2, temple: 0.3, turbines: 0, parapet: 0, falls: 0, mist: 0.1 },

  // ---- K2K: the length of India ----
  // Kashmir: snow peaks, pines, poplars, a road cut into the mountain
  himalaya: { tint: [0.97, 0.985, 1.0], ground: 0.93, rock: 0.50, leaf: 0.36, fog: [40, 250], back: 7, front: 9, relief: 5, wall: 4, terrace: 0, lake: 0,
    ridge: [22, 48, 74, 96], shape: 'alp', snow: 0.5, pine: 34, poplar: 5, rocks: 16, bush: 10, grass: 30, huts: 0.8, parapet: 1, mist: 0.5 },
  // Punjab: flat wheat, poplar windbreaks, farmhouses
  punjab: { tint: [1.0, 0.99, 0.955], ground: 0.92, rock: 0.66, leaf: 0.52, fog: [60, 300], back: 0.2, front: 0.8, relief: 0.3, wall: 0, terrace: 0, lake: 0,
    ridge: [1.5, 3, 4, 5], shape: 'hill', crop: 520, poplar: 11, tree: 3, bush: 8, grass: 40, huts: 1.6, parapet: 0, mist: 0.4 },
  // Delhi, Bengaluru: towers in haze, street lamps
  city: { tint: [0.99, 0.985, 0.98], ground: 0.84, rock: 0.62, leaf: 0.46, fog: [35, 210], back: 0.3, front: 0.8, relief: 0.2, wall: 0, terrace: 0, lake: 0,
    ridge: [3, 5, 7, 8], shape: 'hill', tower: 11, tree: 5, bush: 12, grass: 10, huts: 1.2, lamp: 1, parapet: 0, mist: 0.5 },
  // Chambal and Bundelkhand: clay badlands, forts, thorn scrub
  chambal: { tint: [1.0, 0.975, 0.94], ground: 0.86, rock: 0.58, leaf: 0.52, fog: [60, 320], back: 4, front: 5, relief: 8, wall: 0, terrace: 0, lake: 0,
    ridge: [9, 17, 24, 30], shape: 'mesa', acacia: 11, rocks: 16, bush: 14, grass: 45, huts: 0.6, temple: 0.5, parapet: 0, mist: 0.1 },
  // Satpura and the southern ghats: deep sal forest
  satpura: { tint: [0.97, 0.995, 0.97], ground: 0.82, rock: 0.52, leaf: 0.38, fog: [35, 220], back: 5, front: 4, relief: 4, wall: 0, terrace: 0, lake: 0,
    ridge: [16, 28, 40, 50], shape: 'hill', tree: 52, bamboo: 9, rocks: 10, bush: 34, grass: 70, parapet: 0, mist: 0.8 },
  // Telangana and Rayalaseema: stacked granite boulders, wind farms
  telangana: { tint: [1.0, 0.98, 0.955], ground: 0.87, rock: 0.55, leaf: 0.52, fog: [60, 330], back: 1.5, front: 2, relief: 2, wall: 0, terrace: 0, lake: 0,
    ridge: [8, 15, 21, 26], shape: 'mesa', stack: 6, acacia: 6, palm: 1.5, rocks: 26, bush: 12, grass: 60, huts: 0.7, turbines: 1, parapet: 0, mist: 0.15 },
  // Tamil Nadu: paddy, palmyra, tall temple towers
  tamil: { tint: [0.985, 1.0, 0.97], ground: 0.89, rock: 0.58, leaf: 0.46, fog: [55, 300], back: 0.4, front: 1.4, relief: 1, wall: 0, terrace: 0.6, lake: 0,
    ridge: [4, 12, 22, 30], shape: 'hill', palm: 15, crop: 260, gopuram: 0.8, tree: 5, rocks: 6, bush: 14, grass: 60, huts: 2, parapet: 0, mist: 0.4 },
  // the cape: three seas
  cape: { tint: [0.985, 0.995, 1.0], ground: 0.92, rock: 0.58, leaf: 0.45, fog: [70, 380], back: 0.4, front: 1.8, relief: 1, wall: 0, terrace: 0, lake: 1,
    ridge: [0, 3, 5, 6], shape: 'head', palm: 22, rocks: 14, bush: 12, grass: 50, huts: 1.8, gopuram: 0.3, turbines: 1, parapet: 0, mist: 0.1 },
};
// anything a place doesn't mention, it doesn't have
for (const b of Object.values(BIOMES)) for (const k of ['acacia', 'tree', 'palm', 'bamboo', 'rocks', 'bush', 'grass', 'huts', 'temple', 'turbines', 'falls', 'pine', 'poplar', 'crop', 'tower', 'lamp', 'stack', 'gopuram', 'snow']) b[k] ??= 0;
const SEA = new Set(['creeks', 'cape']);
const NUM = ['ground', 'rock', 'leaf', 'back', 'front', 'relief', 'wall', 'terrace', 'lake', 'mist', 'snow'];

// road surfaces have to be readable at speed: each gets its own value AND its own pattern
const ROAD = { tarmac: 0.60, wet_tarmac: 0.43, gravel: 0.76, broken: 0.64, sand: 0.95, mud: 0.34, wood: 0.70, water: 0.50 };
const ROAD_W = 2.7;      // half width
const APRON_FULL = 210;       // scenery carries on past both ends for the roll-in and the ride-off
const BLEND = 26;        // metres over which one place becomes the next (full run)

// builds in one go
export function buildLevel(...args) { const g = buildLevelSteps(...args); let r; do r = g.next(); while (!r.done); return r.value; }

// the same, pausing often, so the next stretch of road can be built while you ride this one.
// joinL/joinR: this end meets another stage, so stop exactly there. cities: [{ x, name }] signs.
// clean: no decorative potholes or slabs, because anything like that in the road is a real hazard.
export function* buildLevelSteps(scene, shadows, leg, opts) {
  // record exactly what each slice creates: other parts of the game make things between slices
  const made = { m: [], t: [], x: [], a: [] }, lists = [['m', scene.meshes], ['t', scene.transformNodes], ['x', scene.textures], ['a', scene.materials]];
  const g = levelSteps(scene, shadows, leg, made, opts);
  for (;;) {
    const n = lists.map(([, l]) => l.length), r = g.next();
    lists.forEach(([k, l], i) => { for (let j = n[i]; j < l.length; j++) made[k].push(l[j]); });
    if (r.done) return r.value;
    yield;
  }
}

function* levelSteps(scene, shadows, leg, made, { mobile = false, apron = APRON_FULL, seed = 2025, joinL = false, joinR = false, cities = null, clean = false, last = false } = {}) {
  const APRON = apron, fires = [];
  const L = computeLevel(leg);
  const { startX, finishX, profile, surfNameAt, waterZones, checkpoints, obstacles, patches, marks, biomes } = L;
  const rng = mulberry32(seed);
  const X0 = startX - (joinL ? 0 : APRON), X1 = finishX + (joinR ? 0 : APRON);
  const detail = mobile ? 0.55 : 1;

  // ---------- materials ----------
  const flat = (name, color, spec = 0) => {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = color; m.specularColor = new Color3(spec, spec, spec);
    return m;
  };
  const RED = Color3.FromHexString('#ff2e2e');
  const lampMat = new StandardMaterial('lampGlow', scene); lampMat.disableLighting = true; lampMat.backFaceCulling = false; lampMat.specularColor = Color3.Black(); lampMat.emissiveColor = new Color3(0.3, 0.3, 0.31);
  const redMat = flat('red', RED); redMat.emissiveColor = RED.scale(0.25);
  const blackMat = flat('black', Color3.FromHexString('#17181a'));
  const landMat = flat('land', Color3.White()); landMat.backFaceCulling = false; breathe(landMat);
  const glows = [];                 // unlit materials, dimmed by hand as night falls
  const unlit = (name) => {
    const m = new StandardMaterial(name, scene);
    m.disableLighting = true; m.emissiveColor = Color3.White(); m.specularColor = Color3.Black(); m.backFaceCulling = false; glows.push(m);
    return m;
  };

  // ---------- place lookup ----------
  const biomeIx = (x) => { let i = 0; while (i < biomes.length - 1 && x >= biomes[i + 1].x0) i++; return i; };
  const idAt = (x) => biomes[biomeIx(x)].id;
  // [previous, next, blend] around each border
  const mixAt = (x) => {
    const i = biomeIx(x), here = BIOMES[biomes[i].id];
    if (i > 0 && x < biomes[i].x0 + BLEND) return [BIOMES[biomes[i - 1].id], here, 0.5 + 0.5 * ss(x, biomes[i].x0, biomes[i].x0 + BLEND)];
    if (i < biomes.length - 1 && x > biomes[i + 1].x0 - BLEND) return [here, BIOMES[biomes[i + 1].id], 0.5 * ss(x, biomes[i + 1].x0 - BLEND, biomes[i + 1].x0)];
    return [here, here, 0];
  };
  const paramCache = new Map();
  const at = (x) => {
    const k = Math.round(x * 2);
    let r = paramCache.get(k);
    if (!r) {
      const [a, b, t] = mixAt(x); r = {};
      for (const n of NUM) r[n] = lerp(a[n], b[n], t);
      r.tint = a.tint.map((v, i) => lerp(v, b.tint[i], t));
      paramCache.set(k, r);
    }
    return r;
  };
  const grey = (v, tint) => [v * tint[0], v * tint[1], v * tint[2]];

  // ---------- ground shape ----------
  // the ride line without its holes, smoothed: what the wider land follows
  const rideY = (x) => { const w = waterZones.find((z) => x >= z.x0 && x <= z.x1); return w ? w.surfaceY : profile(x); };
  const SN = Math.ceil(X1 - X0) + 1;
  let S = Float32Array.from({ length: SN }, (_, i) => rideY(X0 + i));
  const boxBlur = (src, r) => src.map((_, i) => { let s = 0, n = 0; for (let k = Math.max(0, i - r); k <= Math.min(src.length - 1, i + r); k++) { s += src[k]; n++; } return s / n; });
  S = boxBlur(boxBlur(S, 9), 9);
  const SW = boxBlur(boxBlur(S, 60), 60);
  const sample = (arr, x) => { const f = Math.min(SN - 1.001, Math.max(0, x - X0)), i = Math.floor(f); return lerp(arr[i], arr[i + 1], f - i); };

  // under a bridge the land opens into the gorge while the deck stays level
  const under = (x) => {
    for (const b of marks.bridges) {
      if (!b.gorge || x < b.x0 || x > b.x1) continue;
      const g0 = waterZones.find((w) => w.type === 'gap' && Math.abs(w.x1 - b.x0) < 1), g1 = waterZones.find((w) => w.type === 'gap' && Math.abs(w.x0 - b.x1) < 1);
      const t = (x - b.x0) / (b.x1 - b.x0);
      return b.y - b.gorge * ((g0 ? 1 - t : 0) + (g1 ? t : 0)) - 0.25;
    }
    return profile(x);
  };

  // still water has to be level, so each lakeside place gets one height for its whole shore
  const lakes = [];
  biomes.forEach((b, i) => {
    if (!BIOMES[b.id].lake) return;
    const a = i ? b.x0 : X0, z = i < biomes.length - 1 ? biomes[i + 1].x0 : X1;
    let y = Infinity;
    for (let x = a; x < z; x += 1) y = Math.min(y, sample(S, x) - 1.1);
    for (const w of waterZones) if (w.x0 >= a && w.x1 <= z) y = Math.min(y, w.waterY);
    lakes.push({ x0: a, x1: z, y, sea: SEA.has(b.id) });
  });
  const lakeAt = (x) => lakes.find((l) => x >= l.x0 - BLEND && x <= l.x1 + BLEND);

  // creeks wind away from the road instead of running dead straight
  for (const w of waterZones) {
    w.mid = (w.x0 + w.x1) / 2; w.half = (w.x1 - w.x0) / 2; w.seed = w.mid * 0.37;
    w.soft = marks.bridges.some((b) => b.gorge && (Math.abs(b.x1 - w.x0) < 1 || Math.abs(b.x0 - w.x1) < 1)) ? 12 : 3.5;
  }
  const meander = (w, z) => { const a = Math.max(0, Math.abs(z) - 4); return Math.sin(a * 0.075 + w.seed) * Math.min(13, a * 0.42) - Math.sin(w.seed) * Math.min(13, a * 0.42) * 0.6; };
  const riverY = (w, z) => {
    if (z > 0) return w.waterY - at(w.mid).front * 0.8 * ss(z, 5, 16);
    const lk = lakeAt(w.mid); return lk ? lerp(w.waterY, lk.y, ss(-z, 9, 21)) : w.waterY - (at(w.mid).wall ? 13 * ss(-z, 9, 34) : 0);   // ghat streams tumble away down the slope
  };
  const inChannel = (x, z, pad = 0) => waterZones.some((w) => Math.abs(x - w.mid - meander(w, z)) < w.half + w.soft + pad);

  // where the ghat road is cut into rock; between cuttings the land drops and the view opens
  const cutting = (x) => ss(noise(x * 0.028 + 5), 0.46, 0.60);
  // the height field of this place, mixed with its neighbour's near a border; quiet around water and lakes
  const relief = (x, z) => {
    const i = biomeIx(x), id = biomes[i].id; let r = reliefAt(id, x, z);
    if (i > 0 && x < biomes[i].x0 + BLEND) r = lerp(reliefAt(biomes[i - 1].id, x, z), r, 0.5 + 0.5 * ss(x, biomes[i].x0, biomes[i].x0 + BLEND));
    else if (i < biomes.length - 1 && x > biomes[i + 1].x0 - BLEND) r = lerp(r, reliefAt(biomes[i + 1].id, x, z), 0.5 * ss(x, biomes[i + 1].x0 - BLEND, biomes[i + 1].x0));
    return r * ss(x, X0, X0 + 5) * (1 - ss(x, X1 - 5, X1)) * (at(x).lake && z < 0 ? 1 - ss(-z, 12, 17) : 1);      // stages meet on level ground
  };
  const land = (x, z) => {
    const az = Math.abs(z), B = at(x), s = sample(S, x), n = fbm(x * 0.032 + 40, z * 0.05 + 11) - 0.42;
    let far;
    if (z < 0) {
      far = s + B.back * ss(az, 7, 46) + n * B.relief * 2 * ss(az, 6, 30);
      if (B.wall) far -= 15 * ss(az, 11, 34) * (1 - cutting(x)) * Math.min(1, B.wall / 6);
      if (B.wall) { const jut = buttress(x) * ss(az, 4.6, 5.6) * ss(x, X0, X0 + 5) * (1 - ss(x, X1 - 5, X1)); far += B.wall * ledges(ss(az + jut, 4.9, 8.6), x) * cutting(x) * (0.82 + 0.36 * noise(x * 0.35, z * 0.3)); }
      if (B.terrace > 0.4 && az > 8) far = lerp(far, s - Math.floor((az - 8) / 3.4) * 0.75, B.terrace * (1 - ss(az, 19, 24)));
      if (B.lake) { const lk = lakeAt(x); if (lk) far = lerp(far, lk.y - 1.6, ss(az + (noise(x * 0.045) - 0.5) * 9, 16, 25) * B.lake); }
    } else far = s - B.front * ss(z, 3.9, 15) + n * 1.4 * ss(z, 5, 12);
    far += relief(x, z);
    let y = lerp(under(x), far, z < 0 ? ss(az, 3.3, 8) : ss(az, 3.2, 6.5));
    for (const w of waterZones) {
      const d = Math.abs(x - w.mid - meander(w, z)) - w.half - az * 0.05 + ((noise(x * 0.16, z * 0.13 + 60) - 0.5) * 5 + (noise(x * 0.42, z * 0.35 + 9) - 0.5) * 1.6) * ss(az, 5, 14);      // river banks bitten into by floods
      if (d > w.soft) continue;
      y = lerp(y, Math.min(y, riverY(w, z) - 0.8), (1 - ss(d, -1.5, w.soft)) * ss(az, 3, 5));
    }
    return y;
  };

  // ---------- chunked meshes: the camera only ever draws the few it can see ----------
  const CH = 48, chunks = new Map();
  const chunk = (x) => {
    const k = Math.floor((x - X0) / CH);
    if (!chunks.has(k)) { const c = { land: new Geo(rng), road: new Geo(rng), props: new Geo(rng), hazards: new Geo(rng), lamps: new Geo(rng), wires: new Geo(rng) }; c.props.coarse = mobile; chunks.set(k, c); }
    return chunks.get(k);
  };

  // terrain: big calm facets, tight ones only where creek banks and gorges need them
  const xs = [];
  for (let x = X0; x < X1;) {
    xs.push(x);
    const tight = waterZones.some((w) => x > w.x0 - w.soft - 4 && x < w.x1 + w.soft + 3);
    x = Math.round((x + (tight ? 0.5 : mobile ? 2 : 1)) * 2) / 2;
  }
  xs.push(X1);
  // rows close together where the camera is near enough to see the relief
  const zBack = (mobile ? [2.1, 2.9, 3.7, 4.9, 5.7, 6.6, 7.6, 8.8, 10.2, 12, 14.8, 18.2, 21.6, 25, 30, 37, 46, 58, 74, 92]
    : [2.1, 2.9, 3.7, 4.8, 5.6, 6.4, 7.2, 8, 8.8, 9.6, 10.4, 11.2, 12, 12.8, 13.6, 14.4, 15.2, 16, 18.2, 20, 22, 25, 28, 32, 37, 46, 58, 74, 92]).map((z) => -z);
  const zFront = mobile ? [2.1, 2.9, 3.7, 4.8, 5.6, 6.4, 7.2, 8, 8.8, 9.6, 12, 16, 25, 38] : [2.1, 2.9, 3.7, 4.8, 5.6, 6.4, 7.2, 8, 8.8, 9.6, 10.4, 11.2, 12, 12.8, 13.6, 14.4, 16, 19, 25, 38];
  const nearWater = (x) => waterZones.some((w) => x > w.x0 - w.soft - 5 && x < w.x1 + w.soft + 5);
  for (const rows of [zBack, zFront]) {
    let prev = null;
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i], edge = i === 0 || i === xs.length - 1, tidy = nearWater(x) ? 0 : ORDER[idAt(x)] || 0, rocky = at(x).wall ? cutting(x) : 0;
      if (i % 3 === 0) yield;
      const col = rows.map((z, j) => {
        const order = z < 0 && rocky > 0.1 && z > -13 ? 0 : tidy;        // bare rock keeps its broken edges
        const free = (1 - order) * (Math.abs(z) > 5.5 && !(at(x).terrace > 0.4 && z < 0 && z > -24) ? 1 : 0);   // inner rows stay put so they meet the road
        const step = Math.min(1, (xs[i + 1] ?? x) - x);
        const jx = (edge ? 0 : free) * (noise(x * 3.1, z * 2.3) - 0.5) * step * 1.3, jz = free * (noise(x * 2.7 + 50, z * 1.9) - 0.5) * Math.abs((rows[j + 1] ?? z) - z) * 0.55;
        return [x + jx, land(x + jx, z + jz) - (j === 0 ? 0.3 : j === 1 ? 0.06 : 0), z + jz, relief(x + jx, z + jz)];   // tucked under the road edge
      });
      if (prev) {
        const g = chunk(prev[0][0]).land, B = at(x);
        for (let j = 0; j < rows.length - 1; j++) {
          const face = (a, b, c) => {
            const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
            const nx = e1[1] * e2[2] - e1[2] * e2[1], ny = e1[2] * e2[0] - e1[0] * e2[2], nz = e1[0] * e2[1] - e1[1] * e2[0];
            const tall = Math.max(a[1], b[1], c[1]) - Math.min(a[1], b[1], c[1]), wide = Math.max(Math.abs(e1[2]), Math.abs(e2[2]), Math.abs(e1[0]), Math.abs(e2[0])) || 1;
            const steep = Math.max(1 - Math.abs(ny) / (Math.hypot(nx, ny, nz) || 1), tall > 4 ? tall / wide * 0.62 : 0);
            let v = lerp(B.ground, B.rock, ss(steep, 0.16, 0.5));              // steep faces show rock
            v *= 0.955 + 0.09 * noise(a[0] * 0.09, a[2] * 0.12 + 30);
            v *= 1 + 0.16 * Math.max(-1, Math.min(0.6, (a[3] || 0) * 1.6));      // light gathers on crests and drains from hollows
            if (j < 3) v *= 0.93;                                              // worn verge grounds the road
            g.tri(a, b, c, g.jit(grey(v, B.tint), 0.02));
          };
          if ((tidy && !(rows === zBack && rocky > 0.1 && j < 14)) || (i + j) % 2) { face(prev[j], col[j], col[j + 1]); face(prev[j], col[j + 1], prev[j + 1]); } else { face(prev[j], col[j], prev[j + 1]); face(col[j], col[j + 1], prev[j + 1]); }
        }
      }
      prev = col;
    }
  }

  // ---------- road ----------
  const surfAt = (x) => (x < startX || x > finishX ? 'tarmac' : surfNameAt(x));
  // patch lying on the road, following its slope
  const decal = (g, x0, x1, z0, z1, v, tint, lift = 0.022) => {
    const n = Math.max(1, Math.ceil((x1 - x0) / 0.5));
    for (let i = 0; i < n; i++) {
      const a = lerp(x0, x1, i / n), b = lerp(x0, x1, (i + 1) / n), ya = profile(a) + lift, yb = profile(b) + lift;
      g.quad([a, ya, z0], [b, yb, z0], [b, yb, z1], [a, ya, z1], grey(v, tint));
    }
  };
  // rounded puddle / pothole
  const splat = (g, x, z, rx, rz, v, tint, lift = 0.024) => {
    const n = 9, o = rng() * 6, P = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * 6.283 + o, k = 0.78 + rng() * 0.4, px = x + Math.cos(a) * rx * k; P.push([px, profile(px) + lift, Math.max(-ROAD_W, Math.min(ROAD_W, z + Math.sin(a) * rz * k))]); }
    const c = [x, profile(x) + lift, z];
    for (let i = 0; i < n; i++) g.tri(c, P[i], P[(i + 1) % n], grey(v, tint));
  };
  // hazards and snow sit on an even surface, so they stay easy to read
  let lastRow = null;
  const calm = (q) => { let k = 1; for (const o of obstacles) { const d = Math.abs(o.x - q); if (d < 6) k = Math.min(k, ss(d, 2.6, 6)); } for (const p of patches) if (p.kind === 'snow') { const d = Math.max(p.x0 - 9 - q, q - p.x1 - 9); if (d < 4) k = Math.min(k, ss(d, 0, 4)); } return k; };
  for (let x = X0; x < X1; x += 0.5) {
    if ((x - X0) % 3 === 0) yield;
    const name = surfAt(x + 0.25), next = surfAt(x + 0.75);
    const g = chunk(x).road, T = at(x).tint, b = x + 0.5, ya = profile(x), yb = profile(b);
    if (name === 'wood') {                               // the deck itself is a bridge; this is the gorge floor below it
      const u = Math.min(under(x + 0.01), profile(x) - 0.25), u2 = Math.min(under(b - 0.01), profile(b) - 0.25);
      g.quad([x, u, -3], [b, u2, -3], [b, u2, 3], [x, u, 3], g.jit(grey(at(x).rock, T), 0.04));
      continue;
    }
    const w = waterZones.find((q) => x >= q.x0 && x < q.x1);
    if (w && w.type === 'gap') {                         // bare broken rock down into the gap
      const c = g.jit(grey(at(x).rock * 0.85, T), 0.06);
      g.quad([x, ya, -3], [b, yb, -3], [b, yb, 3], [x, ya, 3], c);
      continue;
    }
    const wob = name === 'tarmac' || name === 'wet_tarmac' ? 0 : 0.22;   // loose surfaces have ragged edges
    const e = (q, s) => s * (ROAD_W + (noise(q * 0.9, s * 9) - 0.5) * 2 * wob);
    const v = (clean && name === 'wet_tarmac' ? 0.55 : ROAD[name]) *      // lighter where small dark hazards must stand out
       (name === 'tarmac' || name === 'wet_tarmac' ? 1 : 0.97 + 0.06 * noise(x * 0.7));
    const c = grey(v, T);
    {
      const rough = wob > 0, Z = mobile ? [-1, -0.78, -0.46, 0, 0.46, 0.78, 1] : [-1, -0.8, -0.63, -0.46, -0.3, -0.05, 0.05, 0.3, 0.46, 0.63, 0.8, 1];
      const row = (q, y) => { const l = Math.abs(e(q, -1)), r = Math.abs(e(q, 1)), k = calm(q); return Z.map((u) => { const z = u * (u < 0 ? l : r); return [q, y + (k ? roadRelief(q, z, rough) * k : 0), z]; }); };
      const A = lastRow && lastRow.x === x && lastRow.rough === rough ? lastRow.r : row(x, ya), B2 = row(b, yb); lastRow = { x: b, rough, r: B2 };
      for (let j = 0; j < Z.length - 1; j++) g.quad(A[j], B2[j], B2[j + 1], A[j + 1], c);
    }
    // kerb: the visible thickness of the road
    for (const s of [-1, 1]) g.quad([x, ya, e(x, s)], [b, yb, e(b, s)], [b, yb - 0.5, e(b, s) + s * 0.22], [x, ya - 0.5, e(x, s) + s * 0.22], grey(v * 0.72, T), [x, ya - 0.2, 0]);
    if (name !== next && next !== 'wood') continue;
    const i = Math.round((x - X0) * 2);
    if (patches.some((p) => p.kind === 'snow' && x > p.x0 - 1 && x < p.x1 + 1)) continue;      // no paint shows through snow
    if (obstacles.some((o) => o.kind === 'breaker' && Math.abs(o.x - x - 0.25) < 1.1)) continue;   // the tar covers the paint
    if (name === 'tarmac' || name === 'wet_tarmac') {
      for (const s of [-1, 1]) decal(g, x, b, s * 2.42, s * 2.3, 0.97, T);
      if (i % 12 < 6) decal(g, x, b, -0.07, 0.07, 0.97, T);
      if (!clean && name === 'wet_tarmac' && rng() < 0.2) splat(g, x, (rng() - 0.5) * 4, 0.9 + rng() * 1.5, 0.22 + rng() * 0.35, 0.80, T);
      if (!clean && name === 'tarmac' && rng() < 0.02) decal(g, x, Math.min(b + 1, X1), -1.9, -0.6, 0.52, T, 0.012);
    } else if (name === 'gravel') {
      for (const s of [-1, 1]) decal(g, x, b, s * 1.2 - 0.3, s * 1.2 + 0.3, 0.68, T, 0.014);
      for (let k = 0; k < 4 * detail; k++) { const r = 0.03 + rng() * rng() * 0.13, z = (rng() - 0.5) * 6.2, px = x + rng() * 0.5; g.blob(px, profile(px) + r * 0.3, z, r, r * 0.7, r, grey(0.45 + rng() * 0.45, T), 0.3); }
    } else if (name === 'broken') {
      if (!clean && rng() < 0.26) splat(g, x, (rng() - 0.5) * 4.2, 0.4 + rng() * 0.7, 0.25 + rng() * 0.45, 0.36, T);
      if (rng() < 0.30) { const z = (rng() - 0.5) * 4; decal(g, x, b, z, z + 0.05, 0.30, T); }
      if (!clean && rng() < 0.4) { const r = 0.08 + rng() * 0.16, z = (rng() < 0.5 ? -1 : 1) * (1.4 + rng() * 1.6); g.box(x, ya + r * 0.25, z, r * 2.4, r * 0.7, r * 1.9, grey(0.55 + rng() * 0.2, T), rng() * 3); }
    } else if (name === 'sand') {
      if (i % 2 === 0) decal(g, x, x + 0.13, -2.4 + noise(x) * 1.2, 1.2 + noise(x, 5) * 1.3, 0.84, T);
    } else if (name === 'mud') {
      for (const s of [-1, 1]) decal(g, x, b, s * 1.05 - 0.26 + noise(x * 0.4, s) * 0.16, s * 1.05 + 0.26, 0.24, T, 0.014);
      if (rng() < 0.13) splat(g, x, (rng() - 0.5) * 3.6, 0.6 + rng() * 1.1, 0.25 + rng() * 0.4, 0.82, T);
      if (rng() < 0.6) { const r = 0.1 + rng() * 0.17; g.blob(x, ya, (rng() < 0.5 ? -1 : 1) * (2.4 + rng() * 0.5), r * 1.6, r, r, grey(0.32, T)); }
    }
  }

  // ---------- water ----------
  const glint = new DynamicTexture('glint', { width: 256, height: 256 }, scene, true);
  {
    const c = glint.getContext(); c.fillStyle = '#d2d2d2'; c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 64; i++) { c.fillStyle = i % 3 ? 'rgba(255,255,255,0.75)' : 'rgba(150,150,150,0.45)'; const w = 14 + rng() * 60, x = rng() * 256, y = rng() * 256, h = 1 + rng() * 2; c.fillRect(x, y, w, h); c.fillRect(x - 256, y, w, h); }
    glint.update(); glint.wrapU = glint.wrapV = Texture.WRAP_ADDRESSMODE; glint.anisotropicFilteringLevel = 8;
  }
  const waterMat = unlit('water'); waterMat.diffuseTexture = glint;
  const waterStrip = (name, rows) => {      // rows: [z, y, xa, xb, value, tint]
    const g = new Geo(rng), uv = [];
    for (let j = 0; j < rows.length - 1; j++) {
      const [z, y, a, b, v, T] = rows[j], [z2, y2, a2, b2, v2] = rows[j + 1], n = Math.max(1, Math.round((b - a) / 40));
      for (let k = 0; k < n; k++) {
        const P = [[lerp(a, b, k / n), y, z], [lerp(a, b, (k + 1) / n), y, z], [lerp(a2, b2, (k + 1) / n), y2, z2], [lerp(a2, b2, k / n), y2, z2]];
        for (const [i0, i1, i2] of [[0, 1, 2], [0, 2, 3]]) {
          g.tri(P[i0], P[i1], P[i2], [1, 1, 1]);
          const base = g.c.length - 12;
          [i0, i1, i2].forEach((q, m) => { const val = q < 2 ? v : v2; for (let ch = 0; ch < 3; ch++) g.c[base + m * 4 + ch] = val * T[ch]; uv.push(P[q][0] / 9, P[q][2] / 5); });
        }
      }
    }
    const m = g.mesh(name, scene, waterMat); m.setVerticesData('uv', new Float32Array(uv)); return m;
  };
  for (const w of waterZones) {
    const T = at(w.mid).tint, rows = [];
    for (let z = 30; z >= (lakeAt(w.mid) ? -26 : -90); z -= 2) { const m = w.mid + meander(w, z), h = w.half + w.soft + 1; rows.push([z, riverY(w, z), m - h, m + h, 0.84 + 0.14 * ss(-z, -4, 40), T]); }
    waterStrip('river', rows);
  }
  for (const l of lakes) {
    const T = at((l.x0 + l.x1) / 2).tint, a = l.x0 - 50, b = l.x1 + 50;
    waterStrip('lake', [-14, -22, -32, -48, -70, -100, ...(l.sea ? [-160, -260, -400] : [])].map((z) => [z, l.y, a - (z < -90 ? 260 : 0), b + (z < -90 ? 260 : 0), 0.90 + 0.14 * ss(-z, 14, 110), T]));
  }

  const fallSites = [];
  for (let x = startX + 34; x < finishX + 60; x += 118) {
    if (!BIOMES[idAt(x)].falls) continue;
    const spot = [0, 12, -12, 24, -24, 36].map((d) => x + d + rng() * 6).find((q) => BIOMES[idAt(q)].falls && !inChannel(q, -24, 20));
    if (spot) fallSites.push(spot);
  }
  const byFall = (x, z) => fallSites.some((f) => (z > -24 ? Math.abs(x - f) < 9 : Math.abs(x - f) < 23 && z > -44));

  // ---------- planting ----------
  const propsAt = (x) => chunk(Math.min(X1 - 1, Math.max(X0, x))).props;
  const leafAt = (x, z) => at(x).leaf * (0.86 + 0.28 * rng()) + ss(-z, 14, 70) * 0.16;   // paler with distance
  const nameMats = [];
  const lampsAt = (x) => chunk(Math.min(X1 - 1, Math.max(X0, x))).lamps;
  const branch = (g, p, q, r, col) => g.beam(p, q, r, r * 0.6, col);
  const make = {
    tree(x, z, y, T) {
      const g = propsAt(x), s = 1.7 + rng() * 1.7, v = leafAt(x, z), lean = (rng() - 0.5) * 0.6;
      branch(g, [x, y - 0.3, z], [x + lean, y + s * 1.25, z], 0.13 * s, grey(v * 0.62, T));
      const n = 2 + Math.floor(rng() * 3);
      for (let i = 0; i < n; i++) { const r = s * (0.55 + rng() * 0.35); g.lump(x + lean + (rng() - 0.5) * s * 1.1, y + s * (1.35 + rng() * 0.75), z + (rng() - 0.5) * s * 0.9, r * 1.15, r * 0.82, r, grey(v * (0.92 + rng() * 0.16), T), 'leaf'); }
    },
    acacia(x, z, y, T) {            // flat-topped thorn tree
      const g = propsAt(x), s = 1.1 + rng() * 0.8, v = leafAt(x, z), top = y + 2.5 * s;
      branch(g, [x, y - 0.2, z], [x + 0.1, y + 1.1 * s, z], 0.13 * s, grey(v * 0.6, T));
      for (let i = 0; i < 3; i++) { const a = i * 2.1 + rng(), px = x + Math.cos(a) * 1.05 * s, pz = z + Math.sin(a) * 0.9 * s, py = top + (rng() - 0.5) * 0.5; branch(g, [x + 0.1, y + 1.05 * s, z], [px, py, pz], 0.07 * s, grey(v * 0.6, T)); g.blob(px, py + 0.1, pz, 1.25 * s, 0.3 * s, 1.05 * s, grey(v, T), 0.2); }
    },
    palm(x, z, y, T) {
      const g = propsAt(x), h = 4.6 + rng() * 3.6, v = leafAt(x, z), lean = (rng() - 0.5) * 2.8, lz = (rng() - 0.5) * 1.2;
      let p = [x, y - 0.3, z];
      for (let i = 1; i <= 5; i++) { const t = i / 5, q = [x + lean * t * t, y + h * t, z + lz * t * t]; g.beam(p, q, 0.17 - 0.016 * i, 0.155 - 0.016 * i, grey(v * (i % 2 ? 0.95 : 1.12), T), 5); p = q; }
      const n = 10, o = rng();
      for (let i = 0; i < n; i++) {                       // fronds: folded blades that arch and droop
        const a = (i / n) * 6.283 + o, len = 2.1 + rng() * 0.7, up = 0.35 + rng() * 0.45, c = Math.cos(a), s = Math.sin(a), wd = 0.34;
        const m = [p[0] + c * len * 0.5, p[1] + up, p[2] + s * len * 0.5], e = [p[0] + c * len, p[1] - 0.45 - rng() * 0.6, p[2] + s * len], from = [p[0], p[1] - 6, p[2]];
        for (const k of [-1, 1]) { const sd = [m[0] - s * wd * k, m[1] - 0.2, m[2] + c * wd * k], cl = g.jit(grey(v * (k > 0 ? 0.82 : 1), T), 0.06); g.tri(p, m, sd, cl, from); g.tri(m, e, sd, cl, from); }
      }
      for (let i = 0; i < 3; i++) g.blob(p[0] + Math.cos(i * 2.1) * 0.17, p[1] - 0.18, p[2] + Math.sin(i * 2.1) * 0.17, 0.13, 0.15, 0.13, grey(0.28, T), 0.1);
    },
    bamboo(x, z, y, T) {
      const g = propsAt(x), v = leafAt(x, z);
      for (let i = 0; i < 9; i++) {
        const a = rng() * 6.283, h = 3.6 + rng() * 2.6, out = 0.5 + rng() * 1.5, b = [x + Math.cos(a) * 0.3, y - 0.2, z + Math.sin(a) * 0.3];
        const m = [b[0] + Math.cos(a) * out * 0.3, y + h * 0.65, b[2] + Math.sin(a) * out * 0.3], e = [b[0] + Math.cos(a) * out, y + h, b[2] + Math.sin(a) * out];
        g.beam(b, m, 0.05, 0.04, grey(v * 1.2, T), 3); g.beam(m, e, 0.04, 0.015, grey(v * 1.2, T), 3);
        for (let k = 0; k < 5; k++) { const t = rng(), q = [lerp(m[0], e[0], t), lerp(m[1], e[1], t), lerp(m[2], e[2], t)], r = rng() * 6.283; g.tri(q, [q[0] + Math.cos(r) * 0.8, q[1] - 0.35, q[2] + Math.sin(r) * 0.5], [q[0] + Math.cos(r + 0.5) * 0.5, q[1] - 0.05, q[2] + Math.sin(r + 0.5) * 0.4], g.jit(grey(v, T), 0.1), [q[0], q[1] - 3, q[2]]); }
      }
    },
    pine(x, z, y, T) {
      const g = propsAt(x), h = 4 + rng() * 5, v = leafAt(x, z), n = 4;
      g.beam([x, y - 0.4, z], [x, y + h * 0.3, z], 0.14, 0.12, grey(v * 0.6, T));
      for (let i = 0; i < n; i++) {
        const y0 = y + h * (0.16 + i * 0.2), r = h * 0.21 * (1 - i * 0.2), top = [x, y0 + h * 0.36, z], o = rng() * 6;
        for (let k = 0; k < 6; k++) { const a = o + k * 1.0472, b = a + 1.0472, p = [x + Math.cos(a) * r, y0, z + Math.sin(a) * r], q = [x + Math.cos(b) * r, y0, z + Math.sin(b) * r]; g.tri(p, q, top, g.jit(grey(rng() < 0.3 ? Math.min(1, v + 0.45) : v, T), 0.06), [x, y0, z]); }   // some faces hold snow
      }
    },
    poplar(x, z, y, T) {
      const s = 1 + rng() * 0.3;
      for (let k = 0; k < 4; k++) { const px = x + k * 2.6, yy = land(px, z), g = propsAt(px), v = leafAt(px, z), h = 7 * s + rng(); g.beam([px, yy - 0.3, z], [px, yy + h * 0.4, z], 0.12, 0.1, grey(v * 0.65, T)); g.blob(px, yy + h * 0.6, z, 0.75, h * 0.42, 0.75, grey(v, T), 0.12); }
    },
    crop(x, z, y, T) {
      const g = propsAt(x), v = 0.72 + rng() * 0.16;
      for (let k = 0; k < 3; k++) { const a = x + (k - 1) * 0.3, h = 0.5 + rng() * 0.28; g.tri([a - 0.13, y - 0.05, z], [a + 0.13, y - 0.05, z], [a + (rng() - 0.3) * 0.2, y + h, z], grey(v * (0.9 + rng() * 0.2), T), [a, y, z - 1]); }
    },
    stack(x, z, y, T) {
      const g = propsAt(x), v = at(x).rock, s = 1.2 + rng() * 1.6; let yy = y;
      for (let k = 0; k < 3; k++) { const r = s * (1 - k * 0.24); g.lump(x + (rng() - 0.5) * r * 0.6, yy + r * 0.62, z, r * 1.25, r * 0.8, r, grey(v * (1 + k * 0.1), T), 'rock'); yy += r * 1.25; }
      for (let k = 0; k < 4; k++) { const r = s * (0.4 + rng() * 0.5); g.blob(x + (rng() - 0.5) * s * 5, y + r * 0.4, z + (rng() - 0.5) * 3, r * 1.2, r * 0.8, r, grey(v, T), 0.16); }
    },
    tower(x, z, y, T) {
      const g = propsAt(x), lm = lampsAt(x), w = 5 + rng() * 5, d = 5 + rng() * 3, floors = 4 + Math.floor(rng() * rng() * 16 + ss(-z, 20, 60) * 5), h = floors * 1.5, v = 0.58 + rng() * 0.22 + ss(-z, 20, 70) * 0.1;
      g.box(x, y + h / 2 - 1, z, w, h + 2, d, grey(v, T)); g.box(x + (rng() - 0.5) * w * 0.4, y + h + 0.6, z, w * 0.3, 1.4, d * 0.4, grey(v * 0.85, T));
      const cols = Math.floor(w / 1.25);
      for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
        const cx = x - w / 2 + (c + 0.5) * (w / cols), cy = y + 0.75 + f * 1.5, zz = z + d / 2 + 0.03, a = [[cx - 0.36, cy - 0.38, zz], [cx + 0.36, cy - 0.38, zz], [cx + 0.36, cy + 0.38, zz], [cx - 0.36, cy + 0.38, zz]];
        if (rng() < 0.5) lm.quad(...a, [1, 1, 1], [cx, cy, z]); else g.quad(...a, grey(0.28, T), [cx, cy, z]);
      }
    },
    gopuram(x, z, y, T) {            // tall temple gateway, tier on tier
      const g = propsAt(x), n = 9; let w = 7.5, yy = y - 0.5;
      g.box(x, yy + 1.4, z, w + 0.8, 2.8, 5, grey(0.66, T)); g.box(x, y + 1.1, z + 2.53, 1.5, 2.6, 0.08, grey(0.12, T)); yy += 2.8;
      for (let i = 0; i < n; i++) { g.box(x, yy + 0.75, z, w, 1.5, w * 0.55, grey(i % 2 ? 0.72 : 0.86, T), 0, 0.93); for (let k = -2; k <= 2; k++) g.box(x + k * w * 0.19, yy + 0.7, z + w * 0.275, w * 0.09, 0.95, 0.35, grey(k ? 0.6 : 0.2, T)); yy += 1.5; w *= 0.885; }
      for (let k = -1; k <= 1; k++) g.beam([x + k * w * 0.3, yy, z], [x + k * w * 0.3, yy + 1.1, z], 0.16, 0.03, grey(0.4, T), 5);
    },
    bush(x, z, y, T) { const g = propsAt(x), r = 0.3 + rng() * 0.6; g.blob(x, y + r * 0.4, z, r * 1.3, r * 0.8, r, grey(leafAt(x, z) * 1.12, T)); },
    rocks(x, z, y, T) {
      const g = propsAt(x), r = 0.25 + rng() * rng() * 1.7, v = at(x).rock * (0.95 + rng() * 0.35);
      g.lump(x, y + r * 0.25, z, r * 1.25, r * 0.8, r, grey(v, T), 'rock');
      if (r > 0.7) g.blob(x + r * 1.3, y + r * 0.1, z + r * 0.5, r * 0.5, r * 0.38, r * 0.45, grey(v, T), 0.3);
    },
    grass(x, z, y, T) {
      const g = propsAt(x), kaas = idAt(x) === 'kaas', v = at(x).leaf * (kaas ? 1.05 : 1.2);
      for (let i = 0; i < 3; i++) {
        const a = rng() * 6.283, h = 0.16 + rng() * 0.26, tip = [x + Math.cos(a) * 0.16, y + h, z + Math.sin(a) * 0.12];
        g.tri([x - 0.04, y - 0.03, z], [x + 0.04, y - 0.03, z], tip, grey(v, T), [x, y, z - 1]);
        if (kaas && i < 2) { const f = 0.05 + rng() * 0.035; g.blob(tip[0], tip[1], tip[2], f, f * 0.7, f, grey(1.04, T), 0.1); }   // plateau in flower
      }
    },
    huts(x, z, y, T) {
      if (noise(x * 1.7, z) > 0.46) fires.push({ x: x + 0.6, y: y + 2.75, z, kind: 'hearth' });       // somebody is cooking
      const g = propsAt(x), w = 3 + rng() * 1.6, d = 2.6, h = 1.7, yaw = (rng() - 0.5) * 0.5, c = Math.cos(yaw), s = Math.sin(yaw);
      const P = (lx, ly, lz) => [x + lx * c - lz * s, y + ly, z + lx * s + lz * c];
      g.box(x, y + h / 2 - 0.4, z, w, h + 0.8, d, grey(0.88, T), yaw);
      const e = w / 2 + 0.45, f = d / 2 + 0.55, from = P(0, h - 1, 0), rc = grey(at(x).rock * 0.75, T);
      g.quad(P(-e, h - 0.15, f), P(e, h - 0.15, f), P(e * 0.8, h + 1.25, 0), P(-e * 0.8, h + 1.25, 0), rc, from);
      g.quad(P(-e, h - 0.15, -f), P(e, h - 0.15, -f), P(e * 0.8, h + 1.25, 0), P(-e * 0.8, h + 1.25, 0), rc, from);
      for (const k of [-1, 1]) g.tri(P(k * e, h - 0.15, f), P(k * e, h - 0.15, -f), P(k * e * 0.8, h + 1.25, 0), rc, from);
      const dr = P(w * 0.18, 0.62, d / 2 + 0.02); g.box(dr[0], dr[1], dr[2], 0.7, 1.25, 0.06, grey(0.16, T), yaw);
      const wn = P(-w * 0.25, 0.95, d / 2 + 0.02); g.box(wn[0], wn[1], wn[2], 0.55, 0.5, 0.06, grey(0.2, T), yaw);
      const wl = P(-w * 0.25, 0.95, d / 2 + 0.07); lampsAt(x).box(wl[0], wl[1], wl[2], 0.4, 0.36, 0.02, [1, 1, 1], yaw);
    },
    temple(x, z, y, T) {            // small stone shrine with a stepped spire
      const g = propsAt(x), col = grey(0.80, T);
      g.box(x, y, z, 5, 1.1, 4.2, grey(0.68, T)); g.box(x, y + 1.6, z, 3, 2.2, 2.8, col); g.box(x, y + 1.35, z + 1.42, 0.8, 1.6, 0.08, grey(0.14, T));
      let w = 3.2, yy = y + 2.75;
      for (let i = 0; i < 7; i++) { g.box(x, yy + 0.3, z, w, 0.6, w * 0.92, grey(i % 2 ? 0.74 : 0.86, T), 0, 0.86); yy += 0.6; w *= 0.84; }
      g.blob(x, yy + 0.2, z, 0.4, 0.28, 0.4, grey(0.6, T), 0.05); g.beam([x, yy, z], [x, yy + 1.5, z], 0.035, 0.02, grey(0.15, T));
      g.tri([x, yy + 1.5, z], [x, yy + 1.0, z], [x + 0.95, yy + 1.2, z], grey(0.15, T), [x, yy, z - 1]);
      for (const k of [-1, 1]) g.beam([x + k * 1.9, y + 0.5, z + 1.8], [x + k * 1.9, y + 2.6, z + 1.8], 0.13, 0.1, grey(0.72, T), 6);
    },
  };
  const Z = { tree: [-11, -66], acacia: [-8, -62], palm: [-7.5, -30], bamboo: [-7, -26], bush: [-4.6, -40], rocks: [-4.4, -46], grass: [-3.5, -17], huts: [-13, -30], temple: [-16, -28],
    pine: [-8, -70], poplar: [-12, -58], crop: [-4.6, -34], stack: [-10, -46], tower: [-19, -72], gopuram: [-20, -34] };
  for (const kind of Object.keys(Z)) {
    for (let x = X0 + 2; x < X1 - 6; x += 10) {
      yield;
      const id = idAt(x), per = BIOMES[id][kind] * (kind === 'grass' || kind === 'bush' || kind === 'crop' ? detail : 1) / 10;
      let n = Math.floor(per) + (rng() < per % 1 ? 1 : 0);
      if (kind === 'tree' || kind === 'palm' || kind === 'pine') n = Math.round(n * (0.35 + 1.3 * noise(x * 0.045 + 80)));   // clearings and thickets
      while (n-- > 0) {
        const px = x + rng() * 10, k = rng();
        // some low planting on the near verge gives parallax without ever covering the bike
        const near = (kind === 'grass' || kind === 'rocks' || kind === 'bush') && rng() < 0.28;
        const z = near ? 3.7 + rng() * 2 : lerp(Z[kind][0], Z[kind][1], kind === 'tree' || kind === 'pine' || kind === 'crop' || kind === 'tower' ? k : k * k);
        if (clean && (kind === 'rocks' || kind === 'bush') && Math.abs(z) < 8.5) continue;      // nothing beside the road that could pass for a hazard on it
        if (inChannel(px, z, ['huts', 'temple', 'tower', 'gopuram', 'stack'].includes(kind) ? 6 : 0)) continue;
        if (kind !== 'grass' && !near && byFall(px, z)) continue;
        if (cities && kind !== 'grass' && z > -15 && cities.some((c) => Math.abs(px - c.x - 2) < 13)) continue;   // keep city names readable
        const y = land(px, z), lk = lakeAt(px);
        if (lk && y < lk.y + 0.25) continue;                                      // nothing grows under the lake
        if (['huts', 'temple', 'tower', 'gopuram'].includes(kind) && Math.abs(land(px + 2.5, z) - land(px - 2.5, z)) > 1.6) continue;
        if (near && kind !== 'grass') { const g = propsAt(px), r = 0.12 + rng() * 0.2; g.blob(px, y + r * 0.3, z, r * 1.3, r * 0.8, r, grey(at(px).rock, at(px).tint), 0.3); continue; }
        make[kind](px, z, y, at(px).tint);
      }
    }
  }

  // ---------- roadside ----------
  let lastTop = null;
  const gates = [startX, finishX, ...checkpoints.map((c) => c.x)];
  const dryRoad = (x, pad = 2) => !gates.some((q) => Math.abs(q - x) < 1.3) && !waterZones.some((w) => x > w.x0 - pad && x < w.x1 + pad) && !marks.bridges.some((b) => x > b.x0 - pad && x < b.x1 + pad);
  for (let x = X0 + 4; x < X1 - 4; x += 1) {
    if (Math.round(x - X0) % 24 === 0) yield;
    const B = BIOMES[idAt(x)], T = at(x).tint, g = propsAt(x), i = Math.round(x - X0);
    // black-and-white parapet stones: the signature of a Sahyadri ghat road
    if (B.parapet && i % 2 === 0 && dryRoad(x) && i % 46 < 38) for (const z of obstacles.some((o) => Math.abs(o.x - x) < 5) ? [-3.15] : [-3.15, 3.2]) g.box(x, profile(x) + 0.17, z, 1.15, 0.62, 0.3, grey((i / 2) % 2 ? (clean ? 0.8 : 0.13) : 0.98, T), 0, 0.9);
    // white guard stones elsewhere
    if (!B.parapet && i % 12 === 0 && dryRoad(x)) for (const z of [-3.2, 3.25]) { g.box(x, profile(x) + 0.17, z, 0.17, 0.62, 0.17, grey(0.98, T)); g.box(x, profile(x) + 0.42, z, 0.18, 0.13, 0.18, grey(0.13, T)); }
    // kilometre stone
    if (i % 90 === 30 && dryRoad(x)) { const y = profile(x); g.box(x, y + 0.35, -3.9, 0.62, 0.9, 0.24, grey(0.98, T)); g.box(x, y + 0.88, -3.9, 0.62, 0.18, 0.24, grey(0.3, T)); g.box(x, y + 1.02, -3.9, 0.62, 0.12, 0.24, grey(0.3, T), 0, 0.6); g.box(x, y + 0.45, -3.775, 0.36, 0.05, 0.02, grey(0.15, T)); g.box(x, y + 0.3, -3.775, 0.26, 0.05, 0.02, grey(0.15, T)); }
    // street lamps
    if (B.lamp && i % 24 === 12 && dryRoad(x)) { const y = profile(x), c = grey(0.3, T); g.beam([x, y - 0.3, -4.1], [x, y + 5.6, -4.1], 0.09, 0.06, c, 6); g.beam([x, y + 5.6, -4.1], [x, y + 5.9, -2.4], 0.05, 0.04, c); lampsAt(x).box(x, y + 5.82, -2.3, 0.34, 0.1, 0.8, [1, 1, 1]); }
    // power line
    if (i % 26 === 0 && !B.parapet && !B.lamp) {
      const z = -8.6, y = land(x, z), top = y + 6.4, c = grey(0.34, T);
      g.beam([x, y - 1, z], [x, top, z], 0.11, 0.07, c, 6); g.box(x, top - 0.45, z, 0.1, 0.1, 1.7, c); g.box(x, top - 1.05, z, 0.1, 0.1, 1.2, c);
      if (lastTop && x - lastTop[0] < 30) for (const dz of [-0.75, 0.75]) for (let k = 0; k < 6; k++) { const p = (t) => [lerp(lastTop[0], x, t), lerp(lastTop[1], top, t) - 0.38 - 4 * 0.75 * t * (1 - t), z + dz]; chunk(x).wires.beam(p(k / 6), p((k + 1) / 6), 0.014, 0.014, c, 3); }
      lastTop = [x, top];
    }
  }

  // bridges: planks, posts, rope rails and trestles down into the gorge
  for (const b of marks.bridges) {
    const T = at(b.x0).tint;
    for (let x = b.x0; x < b.x1 - 0.05; x += 0.4) { const g = propsAt(x); g.box(x + 0.2, b.y - 0.07, (rng() - 0.5) * 0.14, 0.35, 0.13, 5 + rng() * 0.3, g.jit(grey(0.74, T), 0.12)); }
    const g = propsAt(b.x0 + 1);
    for (const z of [-1.7, 1.7]) g.box((b.x0 + b.x1) / 2, b.y - 0.32, z, b.x1 - b.x0, 0.34, 0.22, grey(0.34, T));
    for (let x = b.x0 + 0.3; x <= b.x1; x += 2.85) {
      for (const z of [-2.4, 2.4]) {
        g.box(x, b.y + 0.42, z, 0.13, 1.1, 0.13, grey(0.3, T));
        if (x + 2.85 <= b.x1 + 0.1) for (const h of [0.5, 0.88]) g.beam([x, b.y + h, z], [x + 2.85, b.y + h, z], 0.028, 0.028, grey(0.3, T), 3);
        const f = under(x); if (b.y - f > 1) g.beam([x, f - 0.4, z * 1.12], [x, b.y - 0.2, z * 0.8], 0.14, 0.12, grey(0.36, T));
      }
      const f = under(x); if (b.y - f > 2) { g.beam([x, f + 0.4, -2.4], [x, b.y - 0.6, 2], 0.06, 0.06, grey(0.36, T)); g.beam([x, f + 0.4, 2.4], [x, b.y - 0.6, -2], 0.06, 0.06, grey(0.36, T)); }
    }
  }

  // boats and jetties on open water
  for (const l of lakes) {
    for (let x = Math.max(l.x0, startX - 30) + 14; x < l.x1 - 10; x += l.sea ? 21 : 44) {
      const px = x + rng() * 14, z = -27 - rng() * 17, g = propsAt(px), T = at(px).tint, len = 2.2 + rng() * 1.2, yaw = (rng() - 0.5) * 0.9, c = Math.cos(yaw), s = Math.sin(yaw);
      if (land(px, z) > l.y - 0.4) continue;
      const P = (u, h, v) => [px + u * c - v * s, l.y + h, z + u * s + v * c], rim = [[-1, 0.62, 0], [-0.55, 0.42, 0.55], [0.45, 0.42, 0.55], [1.15, 0.85, 0], [0.45, 0.42, -0.55], [-0.55, 0.42, -0.55]].map(([u, h, v]) => P(u * len, h, v)), keel = [[-0.7, -0.15, 0], [0.75, -0.15, 0]].map(([u, h, v]) => P(u * len, h, v));
      for (let i = 0; i < 6; i++) { const a = rim[i], b = rim[(i + 1) % 6], kk = i === 0 || i === 5 ? keel[0] : i === 2 || i === 3 ? keel[1] : null, cl = grey(0.17, T); if (kk) g.tri(a, b, kk, cl, P(0, 1.2, 0)); else g.quad(a, b, i === 1 ? keel[1] : keel[0], i === 1 ? keel[0] : keel[1], cl, P(0, 1.2, 0)); }
      if (rng() < 0.6) { g.beam(P(0, 0.2, 0), P(0, 3.4, 0), 0.05, 0.03, grey(0.2, T)); g.tri(P(0.05, 3.3, 0), P(0.05, 0.8, 0), P(len * 0.85, 0.95, 0), grey(0.97, T), P(0, 1, -2)); }
    }
    if (l.sea) for (let x = Math.max(l.x0, startX) + 40; x < Math.min(l.x1, finishX); x += 125) {
      const T = at(x).tint, g = propsAt(x);
      for (let z = -15; z > -27; z -= 0.45) g.box(x, l.y + 0.75, z, 1.5, 0.09, 0.38, g.jit(grey(0.72, T), 0.1));
      for (let z = -16; z > -27; z -= 2.6) for (const k of [-0.7, 0.7]) g.beam([x + k, l.y - 1.5, z], [x + k, l.y + 1.25, z], 0.08, 0.07, grey(0.28, T));
    }
  }

  // ---------- waterfalls down the ghat walls ----------
  // A real cliff with a notch in its rim: the water comes over the lip, clings to the rock,
  // breaks on two ledges and widens on the way down into a pool hidden in spray.
  let waterfallTexture = null;
  const spray = [];
  if (fallSites.length) {
    const tex = new DynamicTexture('fallTex', { width: 128, height: 512 }, scene, true), c = tex.getContext();
    c.fillStyle = '#e9ebed'; c.fillRect(0, 0, 128, 512);
    for (let i = 0; i < 260; i++) {        // long soft threads, wrapping top to bottom so the scroll has no seam
      const x = rng() * 128, y = rng() * 512, h = 60 + rng() * 200, w = 0.8 + rng() * 3.2, v = rng() < 0.55 ? '255,255,255' : '176,183,191';
      for (const oy of [0, -512]) { const gr = c.createLinearGradient(0, y + oy, 0, y + oy + h); gr.addColorStop(0, `rgba(${v},0)`); gr.addColorStop(0.5, `rgba(${v},0.75)`); gr.addColorStop(1, `rgba(${v},0)`); c.fillStyle = gr; c.fillRect(x, y + oy, w, h); }
    }
    tex.update(); tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE; tex.anisotropicFilteringLevel = 8; waterfallTexture = tex;
    const mat = unlit('fallMat'); mat.diffuseTexture = tex;
    const puffTex = new DynamicTexture('sprayTex', 128, scene, true), pc = puffTex.getContext();
    pc.clearRect(0, 0, 128, 128);
    for (let i = 0; i < 16; i++) { const x = 40 + rng() * 48, y = 46 + rng() * 36, r = 18 + rng() * 22, gr = pc.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); pc.fillStyle = gr; pc.fillRect(0, 0, 128, 128); }
    puffTex.update(); puffTex.hasAlpha = true;
    const puffMat = unlit('sprayMat'); puffMat.diffuseTexture = puffTex; puffMat.useAlphaFromDiffuseTexture = true; puffMat.disableDepthWrite = true;

    for (const x of fallSites) {
      const T = at(x).tint, W = 21, z0 = -24, seed = x * 0.13, y0 = Math.min(land(x, z0 + 2), land(x - 6, z0 + 2), land(x + 6, z0 + 2)) - 0.5;
      const H = 15 + rng() * 4, LIP = H * 0.86;
      // rim height, dropping to a notch where the stream comes through
      const rim = (u) => H * (1.06 - 0.75 * Math.pow(Math.abs(u) / W, 2.4)) + (fbm(u * 0.16 + seed, 2) - 0.42) * 7 * ss(Math.abs(u), 2, 6);
      const top = (u) => lerp(LIP, Math.max(LIP + 0.9, rim(u)) * (1 - ss(Math.abs(u), W * 0.72, W)) - 2 * ss(Math.abs(u), W * 0.72, W), ss(Math.abs(u), 1.3, 3.1));
      // how far the face steps back with height: sheer drops between two ledges
      const step = (y) => 1.9 * ss(y / H, 0.30, 0.345) + 1.6 * ss(y / H, 0.60, 0.64) + (y / H) * 0.9;
      const face = (u, y) => z0 - step(y + Math.sin(u * 0.5 + seed) * 0.5 * ss(Math.abs(u), 2, 5)) - 2.2 * Math.pow(Math.abs(u) / W, 2) * 3 + 0.9 * (1 - ss(Math.abs(u), 0, 2.6)) * -1;
      const g = propsAt(x), COLS = 26, ROWS = 11, v0 = at(x).rock;
      const P = [];
      for (let i = 0; i <= COLS; i++) {
        const u = (i / COLS * 2 - 1) * W, h = top(u), col = [];
        for (let r = 0; r <= ROWS; r++) {
          const f = r / ROWS, y = lerp(-5, h, f), rough = r === ROWS ? 0.2 : 1;
          col.push([x + u + (noise(u * 0.9 + seed, r * 1.7) - 0.5) * 1.3 * rough, y0 + y, face(u, Math.max(0, y)) + (noise(u * 0.7 + seed + 9, r * 1.3) - 0.5) * 1.5 * (Math.abs(u) < 2.4 ? 0.15 : 1)]);
        }
        const back = land(x + u, z0 - 15);
        col.push([x + u, y0 + h + 0.3 * noise(u, 7), z0 - 9], [x + u, Math.min(back, y0 + h) - 1, z0 - 17]);
        P.push(col);
      }
      for (let i = 0; i < COLS; i++) for (let r = 0; r < P[0].length - 1; r++) {
        const a = P[i][r], b = P[i + 1][r], d = P[i][r + 1], e = P[i + 1][r + 1], inside = [x, y0 + H * 0.3, z0 - 12];
        const band = r >= ROWS ? 1.3 : 0.86 + 0.2 * ((r * 7) % 3) / 2, wet = 1 - 0.2 * (1 - ss(Math.abs((a[0] + b[0]) / 2 - x), 1.5, 4.5));   // lit tops, banded trap, damp rock by the water
        g.tri(a, b, e, g.jit(grey(v0 * band * wet, T), 0.07), inside); g.tri(a, e, d, g.jit(grey(v0 * band * wet, T), 0.07), inside);
      }
      for (let i = 0; i < 9; i++) { const u = (i % 2 ? 1 : -1) * (4 + rng() * (W * 0.55)); make.bush(x + u, z0 - 7 - rng() * 2, y0 + top(u) + 0.1, T); }

      // the water: three overlapping ribbons that follow the rock, each with its own wandering edges
      const w = new Geo(rng), uv = [], N = 34;
      const ribbon = (cx, half, from, to, lift, tone) => {
        const main = cx === 0;
        const row = (k) => {
          const f = k / N, y = lerp(from, to, f), drop = (from - y) / H, hw = half * (0.62 + drop * 0.85) * (0.86 + 0.3 * noise(k * 0.55, cx * 3 + seed)) * (main ? 1 : ss(k, -0.5, 9));   // side strands peel off as a thread
          const mx = cx * (1 + drop * 0.9) + (noise(k * 0.3, seed + cx) - 0.5) * 0.35, zz = Math.max(face(mx, y), face(mx, y + 0.9) + 0.5) + lift;    // leaps clear of each ledge
          return [[x + mx - hw, y0 + y, zz - 0.12], [x + mx, y0 + y, zz + 0.12], [x + mx + hw, y0 + y, zz - 0.12], y];
        };
        for (let k = 0; k < N; k++) {
          const A = row(k), Bq = row(k + 1), shade = (y) => tone * (0.93 + 0.12 * ss(1 - y / H, 0, 1));
          for (const s of [0, 1]) for (const tri of [[A[s], A[s + 1], Bq[s + 1]], [A[s], Bq[s + 1], Bq[s]]]) { const v = shade(A[3]); w.tri(...tri, [v * T[0], v * T[1], v * T[2]], [x, y0, z0 - 30]); for (const q of tri) uv.push((q[0] - x) / 5 + cx, (q[1] - y0) / 13); }
        }
      };
      ribbon(0, 1.25, LIP + 0.12, -1, 0.35, 0.98); ribbon(-0.75, 0.6, LIP * 0.97, -1, 0.5, 1.05); ribbon(0.85, 0.5, LIP * 0.62, -1, 0.55, 1.05);
      // the stream arriving at the lip
      const q = [[x - 1.2, y0 + LIP + 0.35, z0 - 9], [x + 1.2, y0 + LIP + 0.35, z0 - 9], [x + 0.85, y0 + LIP + 0.12, face(0, LIP) + 0.45], [x - 0.85, y0 + LIP + 0.12, face(0, LIP) + 0.45]];
      for (const tri of [[q[0], q[1], q[2]], [q[0], q[2], q[3]]]) { w.tri(...tri, grey(0.97, T)); for (const p of tri) uv.push((p[0] - x) / 5, (p[2] - z0) / 13); }
      const wm = w.mesh('fall', scene, mat); wm.setVerticesData('uv', new Float32Array(uv));

      // pool, broken water and wet boulders at the foot
      const pool = new Geo(rng), pz = z0 + 2.2, py = Math.max(y0 + 0.35, land(x, pz) + 0.1), ring = Array.from({ length: 13 }, (_, i) => { const a = i / 13 * 6.283, k = 0.8 + rng() * 0.4; return [x + Math.cos(a) * 4.6 * k, py, pz + Math.sin(a) * 2.4 * k]; });
      const puv = []; ring.forEach((a, i) => { const t = [[x, py, pz], a, ring[(i + 1) % 13]]; pool.tri(...t, grey(0.98, T)); for (const p of t) puv.push(p[0] / 9, p[2] / 5); });
      pool.mesh('pool', scene, waterMat).setVerticesData('uv', new Float32Array(puv));
      for (let i = 0; i < 12; i++) { const a = rng() * 6.283, r = 0.35 + rng() * 0.75; g.blob(x + Math.cos(a) * (4 + rng() * 1.6), py, pz + Math.sin(a) * (2.1 + rng()), r * 1.2, r * 0.75, r, grey(v0 * 0.85, T), 0.3); }
      for (const [dx, y, s, n] of [[0, py - y0 + 0.9, 5.5, 4], [0, H * 0.32 + 0.5, 3.2, 2], [0, H * 0.62 + 0.4, 2.4, 1]]) for (let i = 0; i < n; i++) {
        const m = MeshBuilder.CreatePlane('spray', { width: s * 1.5, height: s, sideOrientation: 2 }, scene); m.material = puffMat; m.isPickable = false;
        const bx = x + dx + (rng() - 0.5) * s * 0.7, by = y0 + y, bz = face(0, y) + 1.2 + i * 0.35; m.position.set(bx, by, bz); spray.push({ m, x: bx, y: by, ph: rng() * 6 });
      }
    }
  }

  // ---------- turbines ----------
  const spin = [];
  for (let x = Math.max(X0, startX - 30); x < Math.min(X1 - 36, finishX + 140); x += 76) {
    if (!BIOMES[idAt(x)].turbines) continue;
    const px = x + rng() * 34, z = -48 - rng() * 30, y = land(px, z), T = at(px).tint, H = 19 + rng() * 6, g = propsAt(px);
    g.beam([px, y - 1, z], [px, y + H, z], 0.5, 0.26, grey(0.80, T), 8); g.box(px, y + H, z + 0.3, 0.8, 0.8, 2, grey(0.74, T));
    const hub = new TransformNode('hub', scene); hub.position.set(px, y + H, z + 1.5); hub.rotation.z = rng() * 2;
    const bg = new Geo(rng); bg.blob(0, 0, 0, 0.5, 0.5, 0.5, grey(0.7, T), 0.05);
    for (let b = 0; b < 3; b++) { const a = b * 2.0944, c = Math.cos(a), s = Math.sin(a), R = (r, w) => [c * r - s * w, s * r + c * w, 0]; bg.tri(R(0.3, -0.2), R(2, 0.85), R(10, 0), grey(0.86, T), [0, 0, -1]); bg.tri(R(0.3, -0.2), R(2, -0.25), R(10, 0), grey(0.72, T), [0, 0, -1]); }
    const m = bg.mesh('blades', scene, landMat); m.unfreezeWorldMatrix(); m.doNotSyncBoundingInfo = false; m.parent = hub;
    spin.push(hub);
  }

  // ---------- skyline: four layers of hills sinking into haze ----------
  // light is baked into the colours, so the paper-cut layering holds at any distance
  const hazeAt = (x) => at(x).tint.map((v) => v * 0.945);
  const skyMat = unlit('skyline'); skyMat.fogEnabled = false; breathe(skyMat, 0.5);         // the hills have some haze painted in already
  const SHAPES = {
    alp: (x, i) => { const a = 1 - Math.abs(2 * noise(x * 0.019 + i * 13.7) - 1), b = 1 - Math.abs(2 * noise(x * 0.047 + i * 5.3) - 1); return 0.24 + 0.5 * Math.pow(a, 1.3) + 0.2 * b + 0.07 * noise(x * 0.16, i); },
    mesa: (x, i) => { const n = fbm(x * 0.011 + i * 17.3); return 0.16 + 0.5 * ss(n, 0.40, 0.45) + 0.34 * ss(n, 0.55, 0.585) + 0.03 * noise(x * 0.12, i); },
    ghat: (x, i) => { const n = fbm(x * 0.012 + i * 31.7), t = 1 - Math.abs(2 * noise(x * 0.021 + i * 9.1) - 1); return 0.30 + 0.42 * ss(n, 0.28, 0.66) + 0.24 * ss(t, 0.35, 0.8) + 0.07 * noise(x * 0.11, i); },
    hill: (x, i) => 0.22 + 0.95 * Math.pow(fbm(x * 0.013 + i * 23.1), 1.25),
    head: (x, i) => { const n = fbm(x * 0.010 + i * 11.9); return 0.95 * ss(n, 0.47, 0.62) - 0.12 + 0.05 * noise(x * 0.09, i); },
  };
  const LAYERS = [{ z: -88, d: 26, v: 0.60 }, { z: -128, d: 34, v: 0.70 }, { z: -182, d: 42, v: 0.79 }, { z: -250, d: 50, v: 0.86 }];
  const ridgeH = (x, i) => { const [a, b, t] = mixAt(x); return lerp(a.ridge[i] * SHAPES[a.shape](x, i), b.ridge[i] * SHAPES[b.shape](x, i), t); };
  const ridgeBase = (x) => { const lk = lakeAt(x), s = sample(SW, x) - at(x).front * 0.5; return lk ? lerp(s, lk.y, at(x).lake) : s; };
  const SUN = [0.42, 0.72, 0.55];
  for (let i = 0; i < LAYERS.length; i++) {
    const ly = LAYERS[i], pad = 60 + i * 80, padL = joinL ? 4 : pad, padR = joinR ? 4 : pad, step = 3 + i * 1.2, ROWS = 9;
    let g = new Geo(rng), prev = null, seg = 0;
    const flush = () => { const m = g.mesh('ridge' + i, scene, skyMat); if (m) m.applyFog = false; g = new Geo(rng); };
    for (let x = X0 - padL; x <= X1 + padR; x += step) {
      if (seg % 5 === 0) yield;
      const cx = Math.min(X1, Math.max(X0, x)), h = ridgeH(x, i), base = ridgeBase(cx), B = at(cx), hz = hazeAt(cx);
      const col = Array.from({ length: ROWS }, (_, r) => {
        const t = r / (ROWS - 1), j = noise(x * 0.5 + i, r * 3.7);
        return [x + (j - 0.5) * step * 0.7 * (r > 0 && r < ROWS - 1 ? 1 : 0), (r ? base - 3 : base - 34) + (r ? h + 3 : 0) * (Math.pow(t, 0.85) + (r && r < ROWS - 1 ? (j - 0.5) * 0.07 : 0)), ly.z - ly.d * t * (0.8 + 0.4 * noise(x * 0.05, r + i * 5))];
      });
      if (prev) for (let r = 0; r < ROWS - 1; r++) {
        const face = (a, b, c) => {
          const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
          let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; const l = Math.hypot(...n) || 1; n = n.map((q) => q / l); if (n[1] < 0) n = n.map((q) => -q);
          const lit = Math.max(0, n[0] * SUN[0] + n[1] * SUN[1] + n[2] * SUN[2]), my = (a[1] + b[1] + c[1]) / 3 - base;
          const strata = 1 - 0.07 * (Math.floor(my / (2.4 + i)) % 2 ? 1 : 0);                 // the banding of Deccan trap
          const contrast = 0.62 - i * 0.13, v = ly.v * (1 - contrast * 0.62 + contrast * lit) * strata;
          const up = clamp01(my / (9 + i * 5)), k = ss(up, -0.2, 0.8) * (1 - B.mist * 0.12);    // feet dissolve into haze
          const snow = B.snow ? B.snow * 2 * ss(my / Math.max(8, ridgeH(x, i)) + (noise(a[0] * 0.2, my * 0.3) - 0.5) * 0.35, 0.36, 0.5) : 0, vs = lerp(v, 0.80 + 0.24 * lit, Math.min(1, snow));   // snow line
          g.tri(a, b, c, hz.map((q, m) => lerp(q, vs * B.tint[m], k)));
        };
        face(prev[r], col[r], col[r + 1]); face(prev[r], col[r + 1], prev[r + 1]);
      }
      prev = col;
      if (++seg % 40 === 0) flush();
    }
    // a hill fort on the second skyline of the tableland (Sinhagad country)
    if (i === 1) for (let x = startX + 20; x < finishX; x += 9) {
      if (idAt(x) !== 'pune' || ridgeH(x, 1) < 19 || Math.abs(ridgeH(x - 24, 1) - ridgeH(x + 24, 1)) > 2) continue;
      const B = at(x), v = grey(ly.v * 0.82, B.tint), y = ridgeBase(x) + ridgeH(x, 1), z = ly.z - ly.d + 2;
      for (let k = -9; k <= 9; k++) { g.box(x + k * 2, y + 0.9, z, 2.05, 3, 1.4, g.jit(v, 0.02)); if (k % 2) g.box(x + k * 2, y + 2.7, z, 0.9, 0.8, 1.4, v); }
      for (const k of [-19, -4, 4, 19]) { g.beam([x + k, y - 1, z + 0.6], [x + k, y + 4.6, z + 0.6], 2, 1.6, grey(ly.v * 0.76, B.tint), 7); g.beam([x + k, y + 4.6, z + 0.6], [x + k, y + 5.4, z + 0.6], 1.95, 1.95, v, 7); }
      break;
    }
    flush();
  }

  yield* buildLayers({ scene, X0, X1, mobile, joinL, joinR, landMat, skyMat, idAt, at, hazeAt, land, profile, ridgeH, ridgeBase, layers: LAYERS, waterZones, seed: seed + Math.round(X0) });

  // ---------- drifting cloud banks ----------
  const mists = [];
  {
    const tex = new DynamicTexture('mistTex', { width: 256, height: 64 }, scene, true), c = tex.getContext();
    c.clearRect(0, 0, 256, 64);
    for (let i = 0; i < 26; i++) { const x = 45 + rng() * 166, y = 26 + rng() * 14, r = 14 + rng() * 14, gr = c.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,0.20)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, 256, 64); }
    tex.update(); tex.hasAlpha = true;
    const mat = unlit('mistMat'); mat.diffuseTexture = tex; mat.useAlphaFromDiffuseTexture = true; mat.disableDepthWrite = true; mat.fogEnabled = false; mat.alpha = 0.85;
    for (let x = X0; x < X1; x += 27) {
      const px = x + rng() * 20, B = at(px); if (rng() > B.mist) continue;
      const deep = rng(), m = MeshBuilder.CreatePlane('mist', { width: 60 + deep * 70, height: 9 + deep * 12, sideOrientation: 2 }, scene);
      m.position.set(px, ridgeBase(px) + 5 + rng() * 8, -80 - deep * 90); m.material = mat; m.isPickable = false; m.applyFog = false;
      mists.push({ m, x: px, s: 0.5 + rng() * 0.8 });
    }
  }

  // ---------- birds ----------
  const birds = [];
  {
    const mat = unlit('bird'); mat.emissiveColor = new Color3(0.2, 0.21, 0.23);
    const wing = (k) => { const g = new Geo(rng); g.tri([0.22, 0, 0], [-0.18, 0, 0], [-0.12, 0, k * 0.95], [1, 1, 1]); return g; };
    for (let f = 0; f < 3; f++) for (let i = 0; i < 6; i++) {
      const root = new TransformNode('birdRoot', scene), w = [-1, 1].map((k) => { const m = wing(k).mesh('wing', scene, mat); m.unfreezeWorldMatrix(); m.doNotSyncBoundingInfo = false; m.parent = root; return m; });
      root.scaling.setAll(0.95); root.setEnabled(false);
      birds.push({ root, w, f, dx: -Math.abs(i - 2.5) * 1.5, dz: (i - 2.5) * 1.3, dy: rng() * 0.6, ph: rng() * 6 });
    }
  }

  // ---------- brick kilns ----------
  // the landmark of the winter plains: a low oval of stacked bricks round one tall tapering chimney
  {
    const kr = mulberry32((seed + Math.round(X0) * 13) >>> 0), every = { punjab: 150, city: 260, tamil: 300, chambal: 340 };
    for (let x = startX + 40 + kr() * 40; x < finishX - 30;) {
      const gap = every[idAt(x)]; if (!gap) { x += 60; continue; }
      yield;
      const z = -56 - kr() * 7, T = at(x).tint, y = land(x, z), H = 12.5 + kr() * 3;
      if (inChannel(x, z, 9)) { x += 30; continue; }
      const g = new Geo(kr), body = grey(0.5, T), dark = grey(0.34, T);
      g.box(x, y + 0.9, z, 15, 3, 7, body, 0, 0.86); g.box(x, y + 2.7, z, 11.5, 0.7, 4.6, dark, 0, 0.92);
      for (let i = 0; i < 7; i++) g.box(x - 11 + kr() * 22, y + 0.6, z + 5 + kr() * 2.5, 1.6 + kr(), 1.6, 1.1, g.jit(grey(0.58, T), 0.1), (kr() - 0.5) * 0.4);                 // bricks out to dry
      g.beam([x, y + 2, z], [x, y + H, z], 1.05, 0.55, grey(0.42, T), 9); g.beam([x, y + H - 0.5, z], [x, y + H, z], 0.7, 0.72, dark, 9); g.beam([x, y + H * 0.62, z], [x, y + H * 0.66, z], 0.82, 0.8, dark, 9);
      const m = g.mesh('kiln', scene, landMat); m.receiveShadows = true; shadows.addShadowCaster(m); fires.push({ x, y: y + H, z, kind: 'kiln' });
      x += gap * (0.75 + kr() * 0.6);
    }
  }
  // ---------- weather ----------
  for (const p of patches) {
    if (p.kind === 'snow') {                 // lying across the road, thin at both ends, with the ruts of whoever went before
      const depth = (x) => ss(x, p.x0 - 7, p.x0 + 3) * (1 - ss(x, p.x1 - 3, p.x1 + 7));
      for (let x = p.x0 - 7; x < p.x1 + 7; x += 1) {
        if (((x - p.x0) | 0) % 8 === 0) yield;
        const g = chunk(x).road, T = at(x).tint, Z = [-3.05, -1.9, -1.25, -0.85, 0.5, 0.95, 1.8, 3.05];
        const pt = (q, z, j) => { const d = depth(q), rut = j === 2 || j === 3 || j === 4 || j === 5; const zz = Math.abs(z) > 3 ? z * (0.25 + 0.75 * d) + (noise(q * 0.5, z) - 0.5) * 0.5 : z * (0.4 + 0.6 * d); return [q, profile(q) + 0.012 + d * (rut ? 0.018 : 0.035 + 0.05 * noise(q * 0.4, z + 9)), zz]; };
        for (let j = 0; j < Z.length - 1; j++) g.quad(pt(x, Z[j], j), pt(x + 1, Z[j], j), pt(x + 1, Z[j + 1], j + 1), pt(x, Z[j + 1], j + 1), g.jit(grey(j === 2 || j === 4 ? 0.8 : 0.99, T), 0.015));
        if (x % 2 < 1 && depth(x) > 0.7) for (const s of [-1, 1]) if (rng() < 0.6) { const z = s * (3.1 + rng() * 0.5); propsAt(x).blob(x, profile(x) + 0.08, z, 0.8 + rng() * 0.6, 0.22 + rng() * 0.2, 0.5, grey(1, T), 0.2); }
      }
    } else {                                 // tall kans grass, bent over by the gusts: you see the wind before it reaches you
      p.reeds = [];
      for (let x = p.x0 - 26; x < p.x1 + 4; x += (mobile ? 5.5 : 3.6) + rng() * 2) {
        yield;
        const g = new Geo(rng), T = at(x).tint, n = 9;
        for (let i = 0; i < n; i++) { const h = 1.3 + rng() * 0.9, u = rng() - 0.5, ox = u * 0.5, oz = (rng() - 0.5) * 0.5, f = u * 0.5, a = [ox, -0.1, oz], b = [ox + f * 0.4 - 0.08, h * 0.55, oz], c = [ox + f - 0.34, h * 0.86, oz], d = [ox + f - 0.72, h, oz]; const lf = grey(at(x).leaf * 0.7, T); g.beam(a, b, 0.05, 0.035, lf, 3); g.beam(b, c, 0.035, 0.12, grey(at(x).leaf * 1.1, T), 4); g.beam(c, d, 0.12, 0.02, grey(at(x).leaf * 1.25, T), 4); }
        for (let i = 0; i < 7; i++) { const u = rng() - 0.5, h = 0.5 + rng() * 0.5; g.beam([u * 0.6, -0.1, 0], [u * 1.5 - 0.15, h, (rng() - 0.5) * 0.6], 0.07, 0.01, grey(at(x).leaf * 0.6, T), 3); }
        const m = g.mesh('reeds', scene, landMat); m.unfreezeWorldMatrix(); m.doNotSyncBoundingInfo = false;
        const z = -(4.0 + rng() * 1.8); m.position.set(x, land(x, z), z); shadows.addShadowCaster(m); p.reeds.push(m);
      }
    }
  }
  // ---------- things in the road ----------
  // what Indian highways really leave lying about. Dark against the road, never red.
  for (const o of obstacles) {
    const g = o.kind === 'breaker' || o.kind === 'rockfall' || o.kind === 'buffalo' ? propsAt(o.x) : chunk(Math.min(X1 - 1, Math.max(X0, o.x))).hazards, T = at(o.x).tint, y = profile(o.x), { w, h } = o;
    const stones = (n, sx, sz, r0) => { for (let i = 0; i < n; i++) { const r = r0 * (0.4 + rng() * 0.8), x = o.x + (rng() - 0.5) * sx, z = (rng() - 0.5) * sz; g.blob(x, profile(x) + r * 0.35, z, r * 1.2, r * 0.8, r, grey(0.24 + rng() * 0.2, T), 0.28); } };
    if (o.kind === 'breaker') {              // the road's own tar, humped: no paint, no sign, only its shape and the missing lines give it away
      const nm = surfAt(o.x), tar = clean && nm === 'wet_tarmac' ? 0.55 : ROAD[nm];
      const n = 8, sec = (z) => Array.from({ length: n + 1 }, (_, i) => { const u = i / n * 2 - 1, x = o.x + u * w / 2; return [x, profile(x) + 0.015 + h * (1 - u * u) * (Math.abs(z) > 2.5 ? 0.45 : 1), z]; });
      const Z = [-2.68, -2.45, -1, 0.4, 1.7, 2.45, 2.68], R = Z.map(sec);
      for (let j = 0; j < Z.length - 1; j++) for (let i = 0; i < n; i++) g.quad(R[j][i], R[j][i + 1], R[j + 1][i + 1], R[j + 1][i], grey(tar * (i < 1 ? 0.86 : i < 4 ? 0.93 : i < 7 ? 1.03 : 0.9), T));
    } else if (o.kind === 'rockfall') {      // it waits on the slope above; chips on the road show it has happened before
      const rg = new Geo(rng); rg.lump(0, 0, 0, 0.5, 0.44, 0.52, grey(0.17, T), 'rock');
      const kid = []; for (let i = 0; i < 4; i++) { const cg = new Geo(rng); cg.blob(0, 0, 0, 0.15, 0.13, 0.15, grey(0.22, T), 0.25); kid.push(cg); }
      o.mesh = rg.mesh('rock', scene, landMat); o.bits = kid.map((c, i) => ({ m: c.mesh('chip', scene, landMat), dx: (rng() - 0.5) * 2.2, dz: 1.2 + i * 0.7, ph: rng() * 6 }));
      for (const m of [o.mesh, ...o.bits.map((b) => b.m)]) { m.unfreezeWorldMatrix(); m.doNotSyncBoundingInfo = false; m.position.set(o.x, land(o.x, ROCK_Z0) + 0.3, ROCK_Z0); shadows.addShadowCaster(m); }
      stones(6, 3, 4.5, 0.06);
    } else if (o.kind === 'bough') {          // a banyan leaning right across: trunk behind the road, roots hanging to helmet height
      const lf = at(o.x).leaf * 0.62, wood = grey(0.2, T), b0 = land(o.x + 1.6, -5) - 0.4, u = y + h;
      g.beam([o.x + 1.9, b0, -5.2], [o.x + 0.9, u + 0.5, -4.2], 0.62, 0.42, wood, 7); g.beam([o.x + 0.9, u + 0.4, -4.2], [o.x, u + 1.0, -1.2], 0.4, 0.28, wood, 6); g.beam([o.x, u + 1.0, -1.2], [o.x - 0.2, u + 0.75, 2.7], 0.28, 0.1, wood, 5);
      g.beam([o.x + 0.5, b0, -4.9], [o.x + 0.7, u + 0.6, -3.6], 0.16, 0.1, wood, 4); g.beam([o.x + 2.5, b0, -4.6], [o.x + 1.2, u + 0.6, -3.8], 0.14, 0.1, wood, 4);
      for (let i = 0; i < 11; i++) { const k = i / 10, z = lerp(-5, 2.6, k), r = 1.15 - 0.35 * k + rng() * 0.3; g.blob(o.x + 0.5 - k * 0.6 + (rng() - 0.5) * 1.3, u + 1.55 + rng() * 0.7 - k * 0.35, z, r * 1.15, r * 0.72, r, grey(lf * (0.85 + rng() * 0.3), T), 0.26); }
      for (let i = 0; i < 17; i++) { const z = -2.6 + rng() * 5.1, x = o.x + (rng() - 0.5) * (w - 0.5), top = u + 1.0, end = u + rng() * rng() * 0.55; g.beam([x, top, z], [x + (rng() - 0.5) * 0.12, end, z], 0.05, 0.026, grey(0.13, T), 3); }
    } else if (o.kind === 'buffalo') {        // walks across from the verge
      const part = (name, fn) => { const pg = new Geo(rng); fn(pg); const m = pg.mesh('hazard' + name, scene, landMat); m.unfreezeWorldMatrix(); m.doNotSyncBoundingInfo = false; shadows.addShadowCaster(m); return m; }, hide = grey(0.115, T), dark = grey(0.085, T);
      o.mesh = part('Herd', (q) => {
        q.blob(0, 1.0, -0.08, 0.43, 0.44, 0.92, hide, 0.06); q.blob(0, 1.22, 0.42, 0.30, 0.26, 0.36, hide, 0.08); q.blob(0, 1.08, -0.66, 0.33, 0.33, 0.32, hide, 0.08);
        q.beam([0, 1.16, 0.62], [0, 1.12, 1.06], 0.25, 0.17, hide, 6); q.beam([0, 1.18, 1.0], [0, 0.90, 1.42], 0.17, 0.105, dark, 6);
        for (const s of [-1, 1]) { q.beam([s * 0.1, 1.26, 1.03], [s * 0.36, 1.27, 0.90], 0.055, 0.045, grey(0.42, T), 4); q.beam([s * 0.36, 1.27, 0.90], [s * 0.42, 1.40, 0.70], 0.045, 0.012, grey(0.5, T), 4); q.beam([s * 0.13, 1.16, 1.0], [s * 0.34, 1.08, 1.0], 0.06, 0.02, dark, 3); }
        q.beam([0, 1.2, -0.9], [0.05, 0.55, -1.0], 0.03, 0.02, dark, 3);
      });
      o.legs = [[-0.2, 0.42], [0.2, 0.42], [-0.21, -0.62], [0.21, -0.62]].map(([lx, lz], i) => { const m = part('Leg', (q) => { q.beam([0, 0, 0], [0, -0.42, 0.02], 0.125, 0.075, hide, 5); q.beam([0, -0.42, 0.02], [0, -0.84, 0], 0.065, 0.07, dark, 5); }); m.parent = o.mesh; m.position.set(lx, 0.84, lz); return { m, ph: [0, Math.PI, Math.PI * 1.25, Math.PI * 0.25][i] }; });
      o.mesh.position.set(o.x, land(o.x, -6), -6); o.mesh.rotation.y = 0.42;
    } else if (o.kind === 'pothole') {
      const z = (rng() - 0.5) * 0.4, rz = 0.85 + rng() * 0.4;
      splat(g, o.x, z, w * 0.66, rz * 1.32, 0.36, T, 0.026); splat(g, o.x, z, w * 0.5, rz, 0.07, T, 0.034);
      if (rng() < 0.5) splat(g, o.x + w * 0.05, z + 0.1, w * 0.27, rz * 0.5, 0.5, T, 0.04);          // rainwater
      stones(7, w * 1.7, rz * 3, 0.09);
    } else if (o.kind === 'boulder') {
      const r = h * 0.72; g.lump(o.x, y + h * 0.44, 0, w * 0.55, h * 0.64, 0.72, grey(0.2, T), 'rock');
      g.blob(o.x + (rng() - 0.5) * w * 0.4, y + h * 0.3, 0.95 + rng() * 0.2, r * 0.75, h * 0.45, r * 0.7, grey(0.25, T), 0.2); g.blob(o.x + (rng() - 0.5) * w * 0.4, y + h * 0.28, -1.0 - rng() * 0.3, r * 0.7, h * 0.42, r * 0.7, grey(0.24, T), 0.2);
      stones(6, w * 1.6, 3.4, 0.07);
    } else if (o.kind === 'rubble') {        // a small slide, thick on the hill side and thinning across the road
      for (let i = 0; i < 17; i++) { const k = rng(), z = -2.9 + k * 4.4, r = h * (0.62 - 0.28 * k) * (0.7 + rng() * 0.5); g.blob(o.x + (rng() - 0.5) * w * (1 - 0.3 * k), y + r * 0.45, z, r * 1.2, r * 0.85, r, grey(0.2 + rng() * 0.14, T), 0.28); }
      stones(12, w * 1.8, 5, 0.1);
    } else if (o.kind === 'branch') {
      const a = (rng() - 0.5) * 0.5, A = [o.x - a, y + h * 0.45, -2.5], B = [o.x + a, y + h * 0.36, 1.5 + rng() * 0.7];
      g.beam(A, B, h * 0.42, h * 0.2, grey(0.17, T), 7);
      for (let i = 0; i < 6; i++) { const t = 0.3 + rng() * 0.7, p = [lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)], q = [p[0] + (rng() - 0.5) * w * 1.5, y + 0.12 + rng() * h, p[2] + 0.3 + rng() * 0.7]; g.beam(p, q, 0.05, 0.02, grey(0.2, T), 3); g.blob(q[0], q[1], q[2], 0.26, 0.16, 0.26, grey(at(o.x).leaf * 0.75, T), 0.3); }
    } else {                                 // a shredded truck tyre
      for (let k = 0; k < 2; k++) { let p = null; const oz = (k - 0.5) * 0.95, ox = o.x + (rng() - 0.5) * 0.4, R0 = w * 0.55; for (let i = 0; i <= 6; i++) { const a = 0.35 + (i / 6) * 2.4, q = [ox - Math.cos(a) * R0, y + Math.sin(a) * h * 0.95, oz + (i - 3) * 0.06]; if (p) { g.beam(p, q, 0.13, 0.13, grey(0.09, T), 4); } p = q; } }
      for (let i = 0; i < 6; i++) { const x = o.x + (rng() - 0.5) * w * 3; g.box(x, profile(x) + 0.05, (rng() - 0.5) * 2.6, 0.3 + rng() * 0.3, 0.06, 0.16, grey(0.1, T), rng() * 3); }
    }
  }
  yield;

  // ---------- upload ----------
  for (const [k, c] of chunks) {
    yield;
    const l = c.land.mesh('land' + k, scene, landMat); yield; const r = c.road.mesh('road' + k, scene, landMat), p = c.props.mesh('props' + k, scene, landMat), hz = c.hazards.mesh('hazards' + k, scene, landMat);      // hazards apart, so they can stay sharp
    for (const m of [l, r, p, hz]) if (m) m.receiveShadows = true;
    for (const m of [p, hz]) if (m) shadows.addShadowCaster(m);
    c.lamps.mesh('lamps' + k, scene, lampMat); c.wires.mesh('wires' + k, scene, landMat);      // too thin and too high to cast a shadow the eye could find
  }
  chunks.clear();

  // ---------- hazards, checkpoints, finish, start gantry ----------
  const solid = (name, w, h, d, x, y, z, mat) => { const m = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene); m.position.set(x, y, z); m.material = mat; m.isPickable = false; shadows.addShadowCaster(m); return m; };
  for (const w of waterZones) {
    for (const bx of [w.x0, w.x1]) for (const bz of [-2.95, 2.95]) solid('hazard', 0.16, 1.1, 0.16, bx, w.surfaceY + 0.5, bz, redMat);
    if (w.type === 'gap') solid('takeoff', 0.4, 0.08, 5.4, w.x0, w.surfaceY + 0.03, 0, redMat);   // jump here
  }
  const arch = (ax, mat) => {
    const y = profile(ax);
    for (const z of [-3.05, 3.05]) { solid('archPost', 0.2, 4.2, 0.2, ax, y + 1.9, z, blackMat); solid('archFoot', 0.6, 0.3, 0.6, ax, y + 0.05, z, blackMat); }
    return solid('archBeam', 0.2, 0.42, 6.5, ax, y + 4.0, 0, mat);
  };
  const checkMarkers = checkpoints.map((c) => ({ x: c.x, mesh: arch(c.x, redMat) }));
  if (!cities || last) { arch(finishX, redMat); solid('finishBeam2', 0.2, 0.42, 6.1, finishX, profile(finishX) + 3.3, 0, redMat);
    const g = new Geo(rng);      // chequered finish line
    for (let i = 0; i < 3; i++) for (let j = 0; j < 12; j++) decal(g, finishX + i * 0.45, finishX + (i + 1) * 0.45, -2.7 + j * 0.45, -2.25 + j * 0.45, (i + j) % 2 ? 0.1 : 1, [1, 1, 1], 0.03);
    const m = g.mesh('chequer', scene, landMat); m.receiveShadows = true;
  }
  // each city: its name standing in the landscape for the side view, and over the road for the rider
  for (const c of cities || []) {
    yield;
    const y = profile(c.x), name = c.name.toUpperCase();
    arch(c.x, blackMat);
    const tex = new DynamicTexture('cityTex', { width: 1024, height: 192 }, scene, true), x2 = tex.getContext(); x2.clearRect(0, 0, 1024, 192);
    let size = 190; x2.font = `900 ${size}px "Arial Black", Arial, sans-serif`; const w0 = x2.measureText(name).width; size = Math.min(190, size * 1000 / w0); x2.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
    const wide = x2.measureText(name).width / 1024; x2.fillStyle = '#fff'; x2.textBaseline = 'middle'; x2.textAlign = 'center'; x2.fillText(name, 512, 104); tex.update(); tex.hasAlpha = true;
    const face = (nm, v, w, h) => { const m = new StandardMaterial(nm, scene); m.diffuseTexture = tex; m.useAlphaFromDiffuseTexture = true; m.disableLighting = true; m.specularColor = Color3.Black(); m.emissiveColor = new Color3(v, v, v); m.backFaceCulling = false; const p = MeshBuilder.CreatePlane(nm, { width: w, height: h, sideOrientation: 2 }, scene); p.material = m; p.isPickable = false; return p; };
    const W = 19, H = W * 192 / 1024, zz = -8.5, low = Math.min(land(c.x - 6, zz), land(c.x, zz), land(c.x + 10, zz));
    const big = face('cityName', 0.09, W, H); big.position.set(c.x + 2 + W * wide * 0.1, Math.max(low, y - 0.6) + H / 2 - 0.2, zz); nameMats.push(big.material);
    const over = face('citySign', 0.97, 6, 1.125); over.position.set(c.x - 0.13, y + 4.95, 0); over.rotation.y = -Math.PI / 2;
    solid('cityBoard', 0.12, 1.25, 6.3, c.x, y + 4.95, 0, blackMat);
  }
  if (!joinL) arch(startX, blackMat);
  const lampOffMat = flat('lampOff', Color3.FromHexString('#26282c'));
  const lampOnMat = flat('lampOn', RED, 0.2); lampOnMat.emissiveColor = RED.scale(0.55);
  const startLamps = joinL ? [] : [-1, 0, 1].map((i) => solid('lamp', 0.36, 0.36, 0.95, startX, profile(startX) + 4.4, i * 1.7, lampOffMat));

  // ---------- per-frame life ----------
  let time = 0, windNow = 0;
  const update = (dt, focusX, wind = 0) => {
    windNow += (wind - windNow) * Math.min(1, dt * 1.5);
    time += dt;
    for (const h of spin) h.rotation.z -= dt * (0.7 + 3.2 * windNow);
    if (waterfallTexture) waterfallTexture.vOffset = (waterfallTexture.vOffset + dt * 0.55) % 1;
    for (const p of spray) { const k = 1 + 0.12 * Math.sin(time * 0.9 + p.ph); p.m.scaling.set(k, k, 1); p.m.position.x = p.x + Math.sin(time * 0.5 + p.ph) * 0.35; p.m.position.y = p.y + Math.sin(time * 0.7 + p.ph * 2) * 0.2; }
    glint.uOffset = (glint.uOffset + dt * 0.014) % 1;
    for (const q of mists) q.m.position.x = q.x + Math.sin(time * 0.05 * q.s + q.x) * 14;
    for (const b of birds) {
      b.root.setEnabled(true);
      const cx = focusX + ((time * (2.2 + b.f * 0.5) + b.f * 53) % 130) - 60;
      b.root.position.set(cx + b.dx, sample(SW, focusX) + 11 + b.f * 3 + b.dy + Math.sin(time * 0.4 + b.f) * 1.2, -30 - b.f * 14 + b.dz);
      const flap = Math.sin(time * 7 + b.ph) * 0.55 * (0.4 + 0.6 * Math.max(0, Math.sin(time * 0.6 + b.f * 2))) + 0.12;
      b.w[0].rotation.x = flap; b.w[1].rotation.x = -flap;
    }
  };
  // a region's air drifts in over sixty metres, not at a line
  const airMix = (x) => { let s = 0; for (let k = -2; k <= 2; k++) s += airOf(idAt(Math.min(finishX, Math.max(startX, x + k * 15)))); return s / 5; };
  const atmosphereAt = (x) => { const [a, b, t] = mixAt(x); return { fogStart: lerp(a.fog[0], b.fog[0], t), fogEnd: lerp(a.fog[1], b.fog[1], t), haze: hazeAt(x), air: airMix(x) }; };

  // 1 is day, 0 is night: everything that lights itself has to be dimmed by hand
  const setDaylight = (d) => {
    const k = 0.24 + 0.76 * d;
    for (const m of glows) if (m.name !== 'bird') m.emissiveColor.set(k * (0.9 + 0.1 * d), k * (0.94 + 0.06 * d), k * (1.06 - 0.06 * d));
    for (const m of nameMats) { const v = lerp(0.92, 0.09, ss(d, 0.3, 0.6)); m.emissiveColor.set(v, v, v); }   // black by day, lit by night
    const l = lerp(1, 0.3, ss(d, 0.25, 0.7)); lampMat.emissiveColor.set(l, l, l);
    redMat.emissiveColor.copyFrom(RED.scale(0.25 + 0.4 * (1 - d)));
  };
  // free everything this level created
  const dispose = () => {
    const list = shadows.getShadowMap().renderList;
    for (const m of made.m) { const i = list.indexOf(m); if (i >= 0) list.splice(i, 1); m.dispose(); }
    for (const n of made.t) n.dispose(); for (const x of made.x) x.dispose(); for (const a of made.a) a.dispose();
  };
  const setActive = (on) => { for (const m of made.m) m.setEnabled(on); };

  return { ...L, fires, checkMarkers, startLamps, lampOnMat, lampOffMat, update, atmosphereAt, setDaylight, setActive, dispose, groundLine: (x) => sample(S, x),
    groundAt: (x, z) => (Math.abs(z) < 3 ? profile(x) : land(x, z)) };
}
