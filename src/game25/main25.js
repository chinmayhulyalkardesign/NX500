import {
  Engine, Scene, Color3, Color4, Vector3, FreeCamera, Quaternion,
  HemisphericLight, DirectionalLight, ShadowGenerator,
  MeshBuilder, StandardMaterial, SceneLoader,
  ParticleSystem, Texture, DynamicTexture, Sound, TransformNode, SpotLight,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import { inject } from '@vercel/analytics';
import { LEG_CREEKS, LEG_PUNE, LEG_GHATS, LEG_VALLEY, LEG_KAAS, LEG_FULL } from './level.js';
import { buildLevel, buildLevelSteps } from './world.js';
import { createTrials, TUNE } from './trials.js';
import { markNearness, createFinish } from './finish.js';
import { createSuspension } from './suspension.js';
import { createSpin } from './spin.js';
import { createDebris, sampleShape } from './debris.js';
import { createRiderRig } from './riderRig.js';
import { createSfx } from './sfx.js';
import { LEG_K2K, STAGES, CITIES, TOTAL_KM, NAME, makeStage, daylightAt, earlyFor, todaySeed, K_HOP, HUMP, gustAt, weatherPace, patchAt, PATCH_CLOCK, rollRock, resetRock, walkHerd, V_ROLL, V_SLOW, vMaxFor, START_BONUS, BANK, timeFor, cityAfter } from './k2k.js';
import { air } from './air.js';
import { createSmoke } from './smoke.js';
import { setShadowQuality } from './softShadows.js';
import { createClouds } from './layers.js';
import { createK2KUI } from './k2kui.js';

inject();   // Vercel Analytics — vanilla JS entry (no React component: this is a plain Vite app, not Next.js)

// ---------- leg selection ----------
// resolved before any Babylon object is constructed, since the whole scene is built once at
// module load; the Start screen's leg picker just navigates to the right ?leg= URL.
const LEGS = { [LEG_PUNE.id]: LEG_PUNE, [LEG_GHATS.id]: LEG_GHATS, [LEG_VALLEY.id]: LEG_VALLEY, [LEG_KAAS.id]: LEG_KAAS, [LEG_CREEKS.id]: LEG_CREEKS, [LEG_FULL.id]: LEG_FULL, [LEG_K2K.id]: LEG_K2K };
const DEFAULT_LEG_ID = 'k2k';    // the front door: one tap to play, nothing to choose
const legIdParam = new URLSearchParams(location.search).get('leg');
const CURRENT_LEG_ID = LEGS[legIdParam] ? legIdParam : DEFAULT_LEG_ID;
const CURRENT_LEG = LEGS[CURRENT_LEG_ID];
const TRIALS = CURRENT_LEG.rules === 'trials';
const K2K = CURRENT_LEG_ID === 'k2k';
if (K2K) document.body.classList.add('k2k');
let seed = todaySeed();
document.querySelectorAll('.card[data-leg]').forEach((el) => {
  const params = new URLSearchParams(location.search);
  params.set('leg', el.dataset.leg);
  el.href = `?${params.toString()}`;   // preserves e.g. ?touch=1 across leg switches
});
// back to the Start screen's leg picker (drops ?leg so it re-renders that choice, keeps
// everything else e.g. ?touch=1) — a full reload, since the scene is only ever built once
function goToLegSelect() {
  const params = new URLSearchParams(location.search);
  params.delete('leg');
  const qs = params.toString();
  location.href = qs ? `?${qs}` : location.pathname;
}

const WORLD_BG = Color3.FromHexString('#edeef0');
const BIKE_RED = Color3.FromHexString('#e12b2b');
const BLACK = Color3.FromHexString('#17181a');
const G = 12;
const WHEEL_RADIUS = 0.33;
const WASHOUT = 26;            // m/s (~94 km/h): only a reckless, jump-speed entry washes out;
                              // normal fords are a drag/momentum challenge, not a speed gate
const STALL_SPEED = 1.2;       // m/s: crawling this slowly mid-ford means you bogged down
const STALL_GRACE = 0.6;       // seconds under STALL_SPEED before it counts as stalled out

// ---------- engine / scene ----------
// MOBILE = touch-first device → gets on-screen controls and a lighter render tier.
// Both tiers share the same look: shading is baked into the world, so nothing relies on
// post-processing and edges get the canvas's own multisampling.
const MOBILE = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window
  || new URLSearchParams(location.search).has('touch');   // ?touch=1 forces the touch layer (testing / manual preference)
const canvas = document.getElementById('c');
const engine = new Engine(canvas, true, { audioEngine: true });
// render at the screen's real pixel density, capped where extra pixels stop being visible
engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, MOBILE ? 1.5 : 2));
const scene = new Scene(engine);
scene.useRightHandedSystem = true;
markNearness(engine, MOBILE);
scene.clearColor = Color4.FromColor3(WORLD_BG, 1);
scene.fogMode = Scene.FOGMODE_LINEAR;
scene.fogColor = WORLD_BG.clone();   // distance and tint are set per place, every frame

const camera = new FreeCamera('cam', new Vector3(-180, 3, 10), scene);
camera.fov = 47 * Math.PI / 180;
camera.maxZ = 2600;
const finish = createFinish(scene, camera, MOBILE);

// Light levels are balanced so sunlit ground lands just under pure white: overexposing it is
// what used to flatten every surface into the same blank sheet.
const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
hemi.intensity = 1; hemi.diffuse = new Color3(0.60, 0.61, 0.63); hemi.groundColor = new Color3(0.36, 0.37, 0.40); hemi.specular = Color3.Black();
const SUN_DIR = new Vector3(-0.62, -0.72, -0.42).normalize();
const sun = new DirectionalLight('sun', SUN_DIR, scene);
sun.intensity = 0.54;
const shadows = new ShadowGenerator(MOBILE ? 1024 : 2048, sun);
setShadowQuality(shadows, !MOBILE);
shadows.bias = 0.002;
shadows.normalBias = 0.03;
shadows.darkness = 0.05;
// the shadow map covers a fixed window that travels with the bike, instead of being
// stretched over the whole leg, so shadows have crisp edges
sun.autoUpdateExtends = false; sun.autoCalcShadowZBounds = false;
const SHADOW_HALF = MOBILE ? 26 : 34;
sun.orthoLeft = -SHADOW_HALF; sun.orthoRight = SHADOW_HALF; sun.orthoBottom = -SHADOW_HALF; sun.orthoTop = SHADOW_HALF;
sun.shadowMinZ = 1; sun.shadowMaxZ = 170;

// ---------- sky: a soft gradient with a pale sun, always centred on the camera ----------
// painted across 3400 x 900; its edge colours carry on well past that, so a fast jump never looks past the end of the sky
const sky = MeshBuilder.CreatePlane('sky', { width: 5600, height: 1500, sideOrientation: 2 }, scene);
{
  const uv = sky.getVerticesData('uv'); for (let i = 0; i < uv.length; i += 2) { uv[i] = 0.5 + (uv[i] - 0.5) * 5600 / 3400; uv[i + 1] = 0.5 + (uv[i + 1] - 0.5) * 1500 / 900; } sky.setVerticesData('uv', uv);
  const skyTex = new DynamicTexture('sky', { width: 1024, height: 512 }, scene, false);
  const c = skyTex.getContext();
  const grad = c.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#b9bdc3'); grad.addColorStop(0.26, '#d0d3d7'); grad.addColorStop(0.42, '#ecedee'); grad.addColorStop(0.52, '#f4f4f4'); grad.addColorStop(1.0, '#f1f1f1');
  c.fillStyle = grad; c.fillRect(0, 0, 1024, 512);
  const halo = c.createRadialGradient(560, 170, 0, 560, 170, 90);
  halo.addColorStop(0, 'rgba(255,255,255,0.75)'); halo.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = halo; c.fillRect(0, 0, 1024, 512);
  c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(560, 170, 7, 13.2, 0, 0, 7); c.fill();
  skyTex.update(); skyTex.wrapU = skyTex.wrapV = Texture.CLAMP_ADDRESSMODE;
  const skyMat = new StandardMaterial('skyMat', scene);
  skyMat.emissiveTexture = skyTex; skyMat.disableLighting = true; skyMat.fogEnabled = false; skyMat.specularColor = Color3.Black(); skyMat.diffuseColor = Color3.Black();
  sky.material = skyMat; sky.isPickable = false; sky.applyFog = false;
}

// ---------- build the leg ----------
const K_APRON = 150;
// options for one stage: which ends meet another stage, and which cities it passes
const stageOpts = (i, leg) => {
  const st = STAGES[i], len = leg.segments.reduce((a, s) => a + (s.len || 0), 0);
  return { mobile: MOBILE, apron: K_APRON, seed: i + 1, joinL: i > 0, joinR: i < STAGES.length - 1, last: i === STAGES.length - 1, clean: true, cities: CITIES.filter((c) => c.km > st.km0 && c.km <= st.km1).map((c) => ({ name: c.name, x: leg.x0 + Math.min(len - 4, (c.km - st.km0) / (st.km1 - st.km0) * len) })) };
};
const stage0 = K2K ? makeStage(0, seed) : null;
let L = buildLevel(scene, shadows, K2K ? stage0 : CURRENT_LEG, K2K ? stageOpts(0, stage0) : { mobile: MOBILE, clean: true });
// the long road is a chain of stages; ask whichever one x is on
let prevL = null, nextL = null;
const on = (x) => (nextL && x >= L.finishX ? nextL : prevL && x < L.startX ? prevL : L);
const profile = (x) => on(x).profile(x), slopeAt = (x) => on(x).slopeAt(x), surfaceAt = (x) => on(x).surfaceAt(x), waterAt = (x) => on(x).waterAt(x);
let roadWater = L.waterZones, roadThings = L.obstacles, roadSky = L.patches || [], roadFires = L.fires || [];
const chain = () => { const all = [prevL, L, nextL].filter(Boolean); roadWater = all.flatMap((l) => l.waterZones); roadThings = all.flatMap((l) => l.obstacles); roadSky = all.flatMap((l) => l.patches || []); roadFires = all.flatMap((l) => l.fires || []); };
const startX = L.startX;
const live = { profile, surfaceAt, waterAt, get waterZones() { return roadWater; }, get obstacles() { return roadThings; }, get patches() { return roadSky; } };

// ---------- bike model ----------
const bikeMats = {
  body: flatMat('bikeBody', BIKE_RED, 0.25),
  parts: flatMat('bikeParts', Color3.White(), 0.22),     // engine, frame, exhaust, wheels: each part carries its own colour
  rider: flatMat('rider', BLACK, 0.15),
};
function flatMat(name, color, spec = 0) {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = color; m.specularColor = new Color3(spec, spec, spec);
  return m;
}
const meshes = (await SceneLoader.ImportMeshAsync(null, '/', 'rider25.glb', scene)).meshes;
let wheelF = null, wheelR = null, model = null, bodyMesh = null, chassis = null, axleF = null, axleR = null, riderMesh = null;
const spokes = [];
for (const m of meshes) {
  if (m.getTotalVertices && m.getTotalVertices() > 0) {
    m.material = /wheel|spin|chassis|axle/i.test(m.name) ? bikeMats.parts : /rider/i.test(m.name) ? bikeMats.rider : bikeMats.body;
    m.receiveShadows = true; m.hasVertexAlpha = false; shadows.addShadowCaster(m);
  }
  if (/wheelF/i.test(m.name)) wheelF = m;
  if (/wheelR/i.test(m.name)) wheelR = m;
  if (/^spin/i.test(m.name)) spokes[m.name.endsWith('F') ? 0 : 1] = m;          // spokes, discs and their bolts
  if (/^body/i.test(m.name)) bodyMesh = m;
  if (/^chassis/i.test(m.name)) chassis = m;
  if (/^axleF/i.test(m.name)) axleF = m;          // lower fork legs, mudguard, front brake
  if (/^axleR/i.test(m.name)) axleR = m;          // swingarm and rear brake
  if (/^rider/i.test(m.name)) riderMesh = m;
  if (m.name === '__root__') model = m;
}
for (const w of [wheelF, wheelR]) w.rotationQuaternion = null;
const AXLES = [wheelF, wheelR].map((w) => [w.position.x, w.position.y, 0]);
// everything above the springs hangs from one node; the fork slides in it and the swingarm turns in it
const PIVOT = [-0.238, 0.438], susp = createSuspension(scene, bodyMesh.parent, { pivot: PIVOT, front: AXLES[0], rear: AXLES[1] });
for (const m of [bodyMesh, chassis, riderMesh]) m.parent = susp.sprung;
for (const m of [axleF, wheelF]) m.parent = susp.fork;
for (const m of [axleR, wheelR]) { m.parent = susp.arm; m.position.x -= PIVOT[0]; m.position.y -= PIVOT[1]; }
[wheelF, wheelR].forEach((w, i) => { spokes[i].rotationQuaternion = null; spokes[i].parent = w; spokes[i].position.set(0, 0, 0); });
// smears: [z, inner radius, outer radius, grey, how solid] for spokes, disc, disc carrier (and sprocket)
const spin = createSpin([
  { wheel: wheelF, spokes: spokes[0], layers: [[0, 0.03, 0.24, 0.075, 0.5], [0.061, 0.1, 0.147, 0.5, 0.97], [0.060, 0.03, 0.102, 0.13, 0.62], [-0.053, 0.1, 0.147, 0.5, 0.97], [-0.052, 0.03, 0.102, 0.13, 0.62]] },
  { wheel: wheelR, spokes: spokes[1], layers: [[0, 0.03, 0.202, 0.075, 0.5], [0.075, 0.075, 0.119, 0.5, 0.97], [0.074, 0.03, 0.077, 0.13, 0.62], [-0.093, 0.06, 0.106, 0.38, 0.97]] },
], scene);

// ---------- particles: dust + splash ----------
function dotTex(name) {
  const t = new DynamicTexture(name, 64, scene, false);
  const c = t.getContext();
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64); t.update();
  return t;
}
const smoke = createSmoke(scene, SUN_DIR, MOBILE);
let dustRun = 0;                 // metres of loose ground since the last puff

const splash = new ParticleSystem('splash', MOBILE ? 320 : 600, scene);
splash.particleTexture = dotTex('splashTex');
splash.emitter = new Vector3(startX, 0, 0);
splash.minEmitBox = new Vector3(-0.4, 0, -0.4); splash.maxEmitBox = new Vector3(0.4, 0.1, 0.4);
// cooler, denser droplets read as water spray against the warm-pale ground
splash.color1 = new Color4(0.78, 0.83, 0.90, 0.95); splash.color2 = new Color4(0.64, 0.70, 0.80, 0.85);
splash.colorDead = new Color4(0.75, 0.80, 0.88, 0);
splash.minSize = 0.28; splash.maxSize = 1.0; splash.minLifeTime = 0.35; splash.maxLifeTime = 0.75;
splash.emitRate = 0; splash.blendMode = ParticleSystem.BLENDMODE_STANDARD;
splash.gravity = new Vector3(0, -7, 0);
splash.direction1 = new Vector3(-1.8, 4, -0.7); splash.direction2 = new Vector3(1.8, 6.5, 0.7);
splash.minEmitPower = 2.2; splash.maxEmitPower = 5.0; splash.updateSpeed = 0.02;
splash.start();
function doSplash(x, y) { splash.emitter.copyFromFloats(x, y + 0.15, 0); splash.manualEmitCount = 160; }

// ---------- engine sound + music ----------
// engineLoop: the sustained engine loop that runs for the whole session (pre-throttle wait
// through racing) until the result screen appears. bgm: independent music covering the same
// span, restarted alongside it in resetMission() so it tracks each attempt from the top.
// autoplay is off for both — playback is triggered explicitly (Start screen handler, and
// resetMission() on every subsequent restart) so the start-screen click is the one guaranteed
// user gesture that unlocks audio, rather than racing an arbitrary early keydown/tap against
// the AudioContext unlocking.
// A phone can still be downloading a sound when the ride starts, and a play request made before it is ready is
// simply lost. So each sound remembers that it is wanted, and starts by itself the moment it has loaded.
const wanted = new Set();
const whenReady = (name) => () => { if (wanted.has(name)) (name === 'bgm' ? bgmSound : engineLoopSound).play(); };
const startSound = (sound, again = true) => { wanted.add(sound.name); if (!sound.isReady() || (sound.isPlaying && !again)) return; sound.stop(); sound.play(); };
// iPhones treat a web page's sound like a ringtone and mute it with the side switch, unless it says it is playback
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older browser */ }
// a call, a lock or another app can pause all sound; wake it when the player is back
const wakeSound = () => { const c = Engine.audioEngine?.audioContext; if (c && wanted.size && c.state !== 'running' && !document.hidden) c.resume().catch(() => {}); };
for (const e of ['touchend', 'pointerup', 'keydown']) window.addEventListener(e, wakeSound, { passive: true });
document.addEventListener('visibilitychange', wakeSound);
const engineLoopSound = new Sound('engineLoop', '/audio/engine-loop.mp3', scene, whenReady('engineLoop'), { loop: true, autoplay: false, volume: 0.25 });
// per-leg mix: each leg points `src` at its own pre-cut clip (falling back to the original
// shared file if a leg omits it); offset/length are optional — omit them to just loop the
// clip's own full length — while playbackRate and volume give extra character on top
const bgmConf = { src: '/audio/bgm.mp3', rate: 1.0, volume: 0.3, ...CURRENT_LEG.bgm };
if (MOBILE) bgmConf.src = bgmConf.src.replace('bgm-full.mp3', 'bgm-full-phone.mp3');      // same music at half the download
const bgmSound = new Sound('bgm', bgmConf.src, scene, whenReady('bgm'), {
  loop: true, autoplay: false, volume: bgmConf.volume,
  offset: bgmConf.offset, length: bgmConf.length, playbackRate: bgmConf.rate,
});
if (Engine.audioEngine) Engine.audioEngine.useCustomUnlockedButton = true;
const sfx = TRIALS ? createSfx(Engine.audioEngine) : null;
function updateAudio(v, grounded, active) {
  // wait for playback to actually start: scheduling a volume change before then can collide
  // with Babylon's own one-time startup volume write on the same AudioParam and throw.
  // no ramp time on setVolume either: per-frame calls already provide smoothing, and a
  // scheduled ramp is what caused that collision in the first place.
  if (engineLoopSound.isReady() && engineLoopSound.isPlaying) {
    const speedFrac = Math.min(1, v / WASHOUT);
    if (TRIALS) {
      // revs follow the throttle hand and flare in the air
      const gas = input.throttle && active && !bike.dead ? 1 : 0;
      const want = 0.7 + speedFrac * 0.75 + gas * (grounded ? 0.18 : 0.3);
      revs += (want - revs) * 0.12;
      engineLoopSound.setPlaybackRate(revs);
    } else engineLoopSound.setPlaybackRate(0.75 + speedFrac * 1.1);
    let vol = 0.25;
    if (!grounded) vol *= 0.4;   // airborne: duck the engine while the bike is off the ground
    engineLoopSound.setVolume(active && !bike.dead ? vol : 0);
  }
  if (bgmSound.isReady() && bgmSound.isPlaying) {
    bgmSound.setVolume(active ? bgmConf.volume : 0);
  }
}

// ---------- bike physics ----------
const bike = {
  x: startX, y: profile(startX), v: 0, vx: 0, vy: 0,
  grounded: true, pitch: 0, wheelAngle: 0, bump: 0, inFord: false, fordStallT: 0,
  reset() {
    this.x = startX; this.y = profile(startX); this.v = 0; this.vx = 0; this.vy = 0;
    this.grounded = true; this.pitch = slopeAt(startX); this.bump = 0; this.inFord = false; this.fordStallT = 0;
  },
};
bike.reset();

let lastCP = startX;
function respawn(reason) {
  doSplash(bike.x, bike.y);
  bike.x = lastCP; bike.y = profile(lastCP); bike.v = 0; bike.vx = 0; bike.vy = 0;
  bike.grounded = true; bike.pitch = slopeAt(lastCP); bike.bump = 0; bike.inFord = false; bike.fordStallT = 0;
  showFlash(reason, 1100, '#ff2e2e');
}

// ---------- crashes, landings and slow motion (legs with rules: 'trials') ----------
let slow = 1;                // how fast the world runs: 1 is normal, lower is slow motion
let revs = 0.8, deadT = 0, shake = 0, crashes = 0;
const CALM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const AIR_SLOW = 0.68, BIG_AIR = 1.25;   // a light touch, and only on the big jumps
const WRECK_T = 0.32;                    // seconds you see the bike burst before you are riding again
const poseMatrix = (px, py, a) => (p) => { const c = Math.cos(a), s = Math.sin(a); return [px + p[0] * c - p[1] * s, py + p[0] * s + p[1] * c, p[2]]; };
const trials = TRIALS ? createTrials(live, bike, {
  launch(hopped) { if (hopped) sfx.hop(); },
  land(impact, air) {
    susp.kick(-Math.min(1.9, impact * 0.27), -Math.min(2.2, impact * 0.32)); rig.impact(Math.min(1.2, impact / 7));
    if (air > 0.32) { sfx.land(impact); smoke.kick(bike.x, profile(bike.x), Math.min(11, Math.round(4 + impact)), dustTone(), 1 + impact * 0.12); }
  },
  hump(fast) { sfx.hump(fast); if (fast) susp.kick(0.5, 0.2); if (fast) { shake = Math.max(shake, 0.12); smoke.kick(bike.x, profile(bike.x), 4, dustTone()); } },
  slip() { sfx.slip(); },
  crash(reason) {
    if (K2K) K.why = reason;
    crashes++; deadT = 0; shake = 0.35;
    const vx = bike.grounded ? bike.v * Math.cos(bike.pitch) : bike.vx, vy = bike.grounded ? bike.v * Math.sin(bike.pitch) : bike.vy;
    const a = bike.pitch, place = poseMatrix(bike.x, bike.y + 0.02, a);
    debris.burst('red', bodyPoints.map(place), [vx, Math.max(vy, 0)], 2.6, 0.18);
    debris.burst('black', partPoints.map(place), [vx * 0.9, Math.max(vy, 0)], 2.2, 0.13);
    for (const m of [bodyMesh, chassis, axleF, axleR, wheelF, wheelR]) m.setEnabled(false);
    spin.hide();
    loose.forEach((w, i) => { const p = place(AXLES[i]); w.m.setEnabled(true); w.live = true; w.p = [p[0], p[1] + 0.1, 0]; w.v = [vx * (0.55 + 0.35 * (1 - i)), 3 + Math.random() * 2.4, (i ? -1 : 1) * (0.6 + Math.random())]; });
    const h = place([-0.15, 1.05, 0]);
    Object.assign(thrown, { live: true, p: [h[0], Math.max(h[1], profile(h[0]) + 1.15), 0], v: [vx * 0.9 + 2, 5.2, 0.7], a: Math.min(a, 0.5), w: -5.2 });
    riderMesh.parent = thrownNode; riderMesh.position.set(0.15, -1.05, 0);
    smoke.burst(bike.x, profile(bike.x), vx);
    sfx.crash(); if (!K2K) showFlash(reason, 900, '#ff2e2e');
    bike.v = 0; bike.vx = 0; bike.vy = 0;
  },
}) : null;
if (CURRENT_LEG.hop && !K2K) trials.mode.hop = CURRENT_LEG.hop;
const rig = TRIALS ? createRiderRig(riderMesh, scene) : null;
const bodyPoints = TRIALS ? sampleShape(bodyMesh, 0.15) : null;
const partPoints = TRIALS ? sampleShape(chassis, 0.21) : null;
const riderPoints = TRIALS ? sampleShape(riderMesh, 0.17).filter((p) => p[0] < 0.1 || p[1] > 1) : null;
const debris = TRIALS ? createDebris(scene, shadows, (x, z) => on(x).groundAt(x, z), { red: shardMat('shardRed', BIKE_RED, 0.22), black: shardMat('shardBlack', BLACK, 0) }) : null;
function shardMat(name, color, glow) { const m = flatMat(name, color, 0.3); m.emissiveColor = color.scale(glow); m.backFaceCulling = false; return m; }
const thrown = { live: false }, thrownNode = TRIALS ? new TransformNode('thrown', scene) : null;
const loose = TRIALS ? [wheelF, wheelR].map((w) => { const m = w.clone('looseWheel'); m.parent = null; m.setEnabled(false); shadows.addShadowCaster(m); return { m, live: false }; }) : [];
// how fast the world should run this frame, from what the bike is doing
function updateSlow(dt) {
  if (!TRIALS) return;
  if (K2K) { slow += ((bike.dead && deadT < 1 ? 0.28 : 1) - slow) * (1 - Math.exp(-dt * (bike.dead ? 30 : 6))); return; }   // only the ending slows
  const big = raceState === 'racing' && !bike.dead && !bike.grounded && bike.landing && bike.airTotal > BIG_AIR;
  const want = big && bike.airT > 0.12 && bike.landing.t > 0.22 ? AIR_SLOW : 1;
  slow += (want - slow) * (1 - Math.exp(-dt * 7));
  if (want === 1 && slow > 0.985) slow = 1;
}
function trialsRespawn() {
  const x = trials.respawnX(lastCP);
  bike.reset(); trials.reset();
  bike.x = x; bike.y = profile(x); bike.pitch = Math.atan(slopeAt(x)); bike.v = TUNE.RESPAWN_V;
  restoreModel(); jumpRequested = false; prev = null; slow = 1;
  renderX = bike.x; renderY = bike.y; camFocusY = bike.y; camRoll = 0; camPos.copyFromFloats(bike.x - 0.5, bike.y + 2.9, 11.6);
  sfx.respawn();
}
// dust is the colour of what it was a moment ago
const DUST = { tarmac: 0.7, wet_tarmac: 0.62, gravel: 0.8, broken: 0.72, sand: 0.95, mud: 0.45, wood: 0.75, water: 0.8 };
const dustTone = () => (K2K && patchAt(roadSky, bike.x)?.kind === 'snow' ? 1 : DUST[L.surfNameAt(bike.x)] ?? 0.75);
function restoreModel() {
  for (const m of [bodyMesh, chassis, axleF, axleR, wheelF, wheelR]) m.setEnabled(true);
  spin.refresh();
  thrown.live = false; riderMesh.setEnabled(true); riderMesh.parent = bodyMesh.parent; riderMesh.position.set(0, 0, 0);
  rig.snap(); susp.reset(); shake = 0;
}
// the road under each wheel, against the line the bike rides on: its curve, the chatter of the surface, and speed breakers
function roadUnder(dx) {
  const x = renderX + dx, b = surfaceAt(x).bump; let h = profile(x) - renderY - Math.tan(bike.pitch) * dx;
  if (b > 0) h += b * (0.34 * Math.sin(x * 4.5) + 0.2 * Math.sin(x * 7.9 + 1));
  for (const o of roadThings) if (o.kind === 'breaker') { const q = (x - o.x) / (o.w / 2 + 0.12); if (q > -1 && q < 1) h += o.h * (1 - q * q); }
  return h;
}
// everything that reacts: suspension, rider, wreckage, landing outline
function updateTrialsFx(dt, wdt) {
  if (bike.queued) susp.kick(-15 * Math.min(wdt, 1 / 60));      // crouch before the spring
  if (!bike.dead) susp.update(wdt, { ground: roadUnder, down: bike.grounded, v: bike.v });
  const surf = surfaceAt(bike.x);
  rig.update(wdt, { air: !bike.grounded, pitch: bike.pitch, slope: slopeAt(bike.x), brake: raceState === 'racing' && input.brake && bike.v > 1 ? 1 : 0, crouch: bike.queued ? 1 : 0, speed: Math.min(1, bike.v / 28), rough: surf.bump > 0.02 ? 1 : 0 });
  debris.update(wdt);
  for (const w of loose) {
    if (!w.live) continue;
    w.v[1] -= G * wdt; for (let k = 0; k < 3; k++) w.p[k] += w.v[k] * wdt;
    const gy = on(w.p[0]).groundAt(w.p[0], w.p[2]) + 0.31;
    if (w.p[1] < gy) { w.p[1] = gy; w.v[1] = Math.abs(w.v[1]) * 0.5; w.v[0] *= 0.93; }
    w.m.position.set(w.p[0], w.p[1], w.p[2]); w.m.rotation.set(w.p[2] * 0.12, 0, w.m.rotation.z - (w.v[0] / 0.31) * wdt);
  }
  if (thrown.live) {
    thrown.v[1] -= G * wdt; for (let k = 0; k < 3; k++) thrown.p[k] += thrown.v[k] * wdt;
    thrown.a += thrown.w * wdt;
    const gy = on(thrown.p[0]).groundAt(thrown.p[0], thrown.p[2]) + 0.42;
    thrownNode.position.set(...thrown.p); thrownNode.rotation.z = thrown.a;
    if (thrown.p[1] < gy) {            // the rider breaks like everything else in this world
      const at = poseMatrix(thrown.p[0], thrown.p[1], thrown.a);
      debris.burst('black', riderPoints.map((p) => at([p[0] + 0.15, p[1] - 1.05, p[2]])), thrown.v, 2.2, 0.15);
      thrown.live = false; riderMesh.setEnabled(false); sfx.body(); shake = Math.max(shake, 0.18);
    }
  }
  shake *= Math.exp(-dt * 7);
}

const JUMP = 5.7;   // m/s: a natural hop (~1.3 m). fast bikes jump FAR, not high — bridges the gap with a forgiving window
function stepBike(dt, input) {
  const surf = surfaceAt(bike.x);
  const wz = waterAt(bike.x);
  // Space hop: launch off the ground, keeping forward momentum (then A/D rotate in air)
  if (jumpRequested && bike.grounded) {
    const s = slopeAt(bike.x), cosA = 1 / Math.sqrt(1 + s * s);
    bike.grounded = false;
    bike.vy = JUMP + Math.max(0, s) * bike.v * 0.3;   // a touch more pop off an up-slope
    bike.vx = bike.v * cosA;
    bike.y += 0.04;
  }
  jumpRequested = false;
  if (bike.grounded) {
    const s = slopeAt(bike.x);
    const cosA = 1 / Math.sqrt(1 + s * s), sinA = s * cosA;
    let a = (input.throttle ? surf.accel : 0) * Math.max(0, 1 - bike.v / surf.top);
    a -= (input.brake ? 13 : 0) * Math.sign(bike.v || 1);
    a -= G * sinA;
    a -= surf.drag * 0.12 * bike.v;
    // low-grip climb traction: steep + slick + slow = wheelspin
    if (s > 0.08 && surf.grip < 0.85) a -= s * (1 - surf.grip) * 7 * (1 - Math.min(1, bike.v / 9));
    bike.v += a * dt;
    if (bike.v < 0 && !input.brake && s < 0.02) bike.v = 0;
    bike.x += bike.v * cosA * dt;

    const gy = profile(bike.x), prevY = bike.y; bike.y = gy;
    if ((prevY - gy) / dt > 6.5 && bike.v > 11 && !(wz && wz.type === 'gap')) {
      // natural launch off crests/edges — capped so it never moon-jumps.
      bike.grounded = false; bike.vx = bike.v * cosA;
      bike.vy = Math.min(4.0, Math.max(bike.v * -sinA * 0.45, 0)) + 0.8;
      bike.y = prevY;
    } else {
      // at a GAP the auto-launch is suppressed — you drive off the flat lip and
      // sink unless you Space-jump at exactly the right moment. Timed jump required.
      bike.pitch += (Math.atan2(s, 1) - bike.pitch) * Math.min(1, dt * 9);
    }
    const bt = (surf.bump > 0 && bike.v > 4) ? surf.bump * Math.sin(bike.x * 4.5) : 0;
    bike.bump += (bt - bike.bump) * Math.min(1, dt * 12);

    if (wz && wz.type === 'ford') {
      if (!bike.inFord) { bike.inFord = true; bike.fordStallT = 0; doSplash(bike.x, wz.waterY); if (bike.v > WASHOUT) { respawn('WASHED OUT'); return; } }
      // too little momentum and the ford's drag bogs you down before you reach the far bank
      if (bike.v < STALL_SPEED) { bike.fordStallT += dt; if (bike.fordStallT > STALL_GRACE) { respawn('STALLED OUT'); return; } }
      else bike.fordStallT = 0;
    } else { bike.inFord = false; bike.fordStallT = 0; }
    if (wz && wz.type === 'gap' && bike.y < wz.waterY) { respawn('DROWNED'); return; }
  } else {
    bike.vy -= G * dt;
    bike.x += bike.vx * dt; bike.y += bike.vy * dt;
    if (wz && bike.y < wz.waterY) { respawn('DROWNED'); return; }
    const gy = profile(bike.x);
    if (bike.y <= gy) {
      bike.y = gy; bike.grounded = true;
      const s = slopeAt(bike.x), sa = Math.atan2(s, 1);
      bike.v = Math.max(0, bike.vx * Math.cos(sa) + bike.vy * Math.sin(sa));
      const mis = Math.abs(bike.pitch - sa), gscrub = 1 - (1 - surf.grip) * 0.3;
      if (mis > 0.55) bike.v *= 0.55 * gscrub; else if (mis > 0.28) bike.v *= 0.85 * gscrub;
      bike.pitch = sa; bike.inFord = false;
    }
  }
  if (bike.x < startX - APPROACH_D - 2) { bike.x = startX - APPROACH_D - 2; bike.v = Math.max(0, bike.v); }
  bike.wheelAngle -= (bike.v / WHEEL_RADIUS) * dt;
}

// ---------- start sequence ----------
// The bike rolls in from far down the track and DECELERATES smoothly, arriving at the start
// line (the gantry, at startX) at exactly CREEP speed the instant the countdown hits GO. Because
// it lands at CREEP and the post-GO wait continues at CREEP, velocity is continuous → no jerk.
const CREEP = 2.6;                     // m/s (~9 km/h) idle roll — the post-GO "creep until throttle" speed
const ROLLIN_T = 3.0;                  // countdown / cinematic roll-in duration (3-2-1)
const APPROACH_D = 32;                 // metres of visible roll-in from the far horizon toward the line
// decel profile solved so distance covered over ROLLIN_T equals APPROACH_D and end speed == CREEP:
const V0 = 2 * APPROACH_D / ROLLIN_T - CREEP;   // ≈18.7 m/s entry speed → eases down to CREEP at GO

// cinematic roll-in: position is a deterministic function of the countdown so it lands on the
// line exactly at GO. Velocity eases (smoothstep) from V0 to CREEP with zero acceleration at GO.
function rollinBike(dt) {
  const p = Math.min(1, Math.max(0, (ROLLIN_T - countT) / ROLLIN_T));   // 0 at "3" → 1 at GO
  const S = p * p * p - 0.5 * p * p * p * p;                            // ∫ smoothstep
  const sm = p * p * (3 - 2 * p);
  bike.x = (startX - APPROACH_D) + ROLLIN_T * (CREEP * p + (V0 - CREEP) * (p - S));
  bike.v = CREEP + (V0 - CREEP) * (1 - sm);
  bike.grounded = true; bike.bump = 0;
  bike.y = profile(bike.x); bike.pitch = slopeAt(bike.x);
  bike.wheelAngle -= (bike.v / WHEEL_RADIUS) * dt;
}

// post-GO wait: constant creep forward until the player throttles (keeps the creep-until-throttle feel)
function creepBike(dt) {
  bike.v = CREEP;
  bike.x += CREEP * dt;
  bike.grounded = true; bike.bump = 0;
  bike.y = profile(bike.x); bike.pitch = slopeAt(bike.x);
  bike.wheelAngle -= (CREEP / WHEEL_RADIUS) * dt;
}

// render sync: the mesh follows an interpolated position so motion stays smooth
// regardless of how many fixed physics steps a given render frame consumed.
function syncModel(x, y, pitch, bump, wheel, z = 0) {
  model.position.set(x, y + 0.02, z);
  model.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, K2K ? K.roll : 0, pitch);
  if (!bike.dead) spin.update(wheel, bike.grounded ? bike.v : bike.vx, Math.min(0.05, engine.getDeltaTime() / 1000) * slow);
}

// ---------- input ----------
const input = { throttle: false, brake: false, steer: 0 };
let jumpRequested = false;
const KEYMAP = { w: 'throttle', arrowup: 'throttle', s: 'brake', arrowdown: 'brake' };
window.addEventListener('keydown', (e) => {
  const k = KEYMAP[e.key.toLowerCase()];
  if (k) { input[k] = true; e.preventDefault(); }   // take-off (stage → racing) is handled in frame() so a held W launches at GO too
  if (e.key === ' ') { if (!e.repeat) jumpRequested = true; e.preventDefault(); }   // Space = hop the bike
  if (e.key.toLowerCase() === 'r' && !(K2K && !K.on)) resetMission();
  if (e.key.toLowerCase() === 'l' && ended) goToLegSelect();
});
window.addEventListener('keyup', (e) => { const k = KEYMAP[e.key.toLowerCase()]; if (k) input[k] = false; });

// ---------- steering (Numb and Number only): device tilt on mobile, A/D as a keyboard fallback ----------
// a subtle swerve, not a lane change — see TUNE.SWERVE in trials.js for the actual travel distance.
let keySteer = 0, tiltSteer = 0;
if (K2K) {
  const STEER_KEYS = { a: -1, arrowleft: -1, d: 1, arrowright: 1 };
  const keyL = new Set(), keyR = new Set();   // track which physical keys are down, so releasing one doesn't cancel the other
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase(), v = STEER_KEYS[k];
    if (v === -1) keyL.add(k); else if (v === 1) keyR.add(k); else return;
    keySteer = (keyR.size ? 1 : 0) - (keyL.size ? 1 : 0);
  });
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    if (!(k in STEER_KEYS)) return;
    keyL.delete(k); keyR.delete(k);
    keySteer = (keyR.size ? 1 : 0) - (keyL.size ? 1 : 0);
  });

  const TILT_DEADZONE = 2.5, TILT_RANGE = 18;   // degrees: no response inside the deadzone, full steer at the range
  let tiltZero = null;   // captured from the first reading once enabled — whatever angle the phone is held at becomes "center"
  const onTilt = (e) => {
    if (e.gamma == null) return;
    if (tiltZero === null) tiltZero = e.gamma;
    const d = e.gamma - tiltZero, mag = Math.max(0, Math.abs(d) - TILT_DEADZONE);
    tiltSteer = Math.max(-1, Math.min(1, Math.sign(d) * mag / (TILT_RANGE - TILT_DEADZONE)));
  };
  const enableTilt = () => { tiltZero = null; window.addEventListener('deviceorientation', onTilt); };
  // iOS gates deviceorientation entirely behind an explicit, gesture-triggered permission grant — the
  // listener just sits inert until it's granted, so it's always safe to attach it up front. The
  // permission call itself still has to fire from the "Ride" tap (the gesture), not on load.
  window.__requestTiltPermission = () => {
    if (!MOBILE) return;
    enableTilt();
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().catch(() => {});   // Android/desktop: no such gate, nothing to await
    }
  };
}

// ---------- HUD ----------
const hud = {
  time: document.getElementById('time'), speed: document.getElementById('speed'),
  state: document.getElementById('state'), dist: document.getElementById('dist'), msg: document.getElementById('msg'),
};
const hintEl = document.getElementById('hint');
let titleEl = null;
function showTitle(title, subtitle) {
  if (!titleEl) {
    titleEl = document.createElement('div');
    titleEl.style.cssText = `position:fixed;left:50%;top:16px;transform:translateX(-50%);font-family:monospace;text-align:center;z-index:6;pointer-events:none;transition:opacity 0.8s ease;`;
    document.body.appendChild(titleEl);
  }
  titleEl.innerHTML = `<div style="font-size:22px;font-weight:600;letter-spacing:0.14em;color:#17181a">${title}</div><div style="font-size:11px;letter-spacing:0.24em;color:#8a8d92;margin-top:6px">${subtitle}</div>`;
  titleEl.style.opacity = '1';
  clearTimeout(titleEl._t);
  titleEl._t = setTimeout(() => { titleEl.style.opacity = '0'; }, 4200);
}
let flashEl = null;
function showFlash(text, ms, color) {
  if (!flashEl) {
    flashEl = document.createElement('div');
    flashEl.style.cssText = 'position:fixed;left:50%;top:16%;transform:translateX(-50%);font-family:monospace;font-size:18px;font-weight:600;letter-spacing:0.12em;z-index:6;pointer-events:none;';
    document.body.appendChild(flashEl);
  }
  flashEl.textContent = text; flashEl.style.color = color || '#17181a'; flashEl.style.opacity = '1';
  clearTimeout(flashEl._t); flashEl._t = setTimeout(() => { flashEl.style.transition = 'opacity 0.4s'; flashEl.style.opacity = '0'; }, ms);
  flashEl.style.transition = 'none';
}

// "SPACE" prompt shown as you approach the gap lip
const jumpPrompt = document.createElement('div');
jumpPrompt.style.cssText = 'position:fixed;left:50%;top:24%;transform:translateX(-50%);font-family:monospace;font-size:22px;font-weight:700;letter-spacing:0.15em;color:#ff2e2e;z-index:6;pointer-events:none;opacity:0;transition:opacity 0.12s;';
jumpPrompt.textContent = MOBILE ? '▲ JUMP ▲' : '▲ SPACE ▲';
document.body.appendChild(jumpPrompt);

// pulsating "W" throttle prompt for the rolling start (hidden once the player throttles)
const pulseStyle = document.createElement('style');
pulseStyle.textContent = '@keyframes nxpulse{0%,100%{opacity:0.45;transform:translateX(-50%) scale(0.94)}50%{opacity:1;transform:translateX(-50%) scale(1.06)}}';
document.head.appendChild(pulseStyle);
const throttlePrompt = document.createElement('div');
throttlePrompt.style.cssText = 'position:fixed;left:50%;top:63%;transform:translateX(-50%);font-family:monospace;font-weight:700;letter-spacing:0.14em;text-align:center;z-index:6;pointer-events:none;opacity:0;';
throttlePrompt.innerHTML = `<div style="font-size:34px">▲ ${MOBILE ? 'GAS' : 'W'} ▲</div>${MOBILE ? '' : '<div style="font-size:14px;letter-spacing:0.26em;margin-top:4px">THROTTLE</div>'}`;
document.body.appendChild(throttlePrompt);

// big 3-2-1-GO start countdown
const bigCount = document.createElement('div');
bigCount.style.cssText = 'position:fixed;left:50%;top:28%;transform:translate(-50%,-50%);font-family:monospace;font-weight:700;font-size:clamp(80px,16vw,180px);line-height:1;color:#17181a;z-index:7;pointer-events:none;';
document.body.appendChild(bigCount);
let lastCount = '';
function setCount(txt) {
  if (txt === lastCount) return;
  lastCount = txt;
  if (sfx && txt) sfx.count(txt === 'GO');
  bigCount.textContent = txt;
  bigCount.style.color = txt === 'GO' ? '#ff2e2e' : '#17181a';
  bigCount.animate(
    [{ transform: 'translate(-50%,-50%) scale(1.5)', opacity: 0.15 }, { transform: 'translate(-50%,-50%) scale(1)', opacity: 1 }],
    { duration: 260, easing: 'ease-out' });
}

// fade-to-black overlay for the finish outro (sits above the scene/HUD, below the results text)
const blackout = document.createElement('div');
blackout.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;z-index:8;pointer-events:none;transition:opacity 0.1s linear;';
document.body.appendChild(blackout);

// ---------- Time Attack mission ----------
const MEDAL = CURRENT_LEG.medal;   // finish elapsed seconds
const BEST_KEY = `nx_${CURRENT_LEG.id}${TRIALS ? '_trials' : ''}_best`;   // a different track and rules need their own record
let started, finished, ended, elapsed, bonusEarned, timeLeft, finalTime, passed, resultShown;
let raceState, finishT, countT;
// how smoothly the last ride ran; if it struggled, the next one gets simpler shadows. Only ever changed between
// rides, because rebuilding them mid-ride would itself be a stutter.
const pace = { t: 0, n: 0, full: !MOBILE };
scene.onAfterRenderObservable.add(() => { const d = engine.getDeltaTime(); if (raceState === 'racing' && d < 1000) { pace.t += d; pace.n++; } });
function easeOff() { if (pace.t > 6000 && pace.t / pace.n > 24) { if (pace.full) { pace.full = false; setShadowQuality(shadows, false); } else finish.less(); } pace.t = pace.n = 0; }
function resetMission() {
  easeOff();
  if (K2K) { startK2K(); return; }
  bike.reset();
  if (TRIALS) { trials.restart(); restoreModel(); smoke.clear(); debris.clear(); for (const w of loose) { w.live = false; w.m.setEnabled(false); } crashes = 0; slow = 1; }
  prev = null;
  bike.x = startX - APPROACH_D; bike.v = V0;   // spawn far down the track; roll-in decelerates to the line by GO
  lastCP = startX;
  // snap camera + interpolation to the FAR establishing pose the cinematic roll-in tracks in from
  acc = 0; renderX = bike.x; renderY = profile(bike.x);
  camFocusY = profile(bike.x); camRoll = 0;
  camPos.copyFromFloats(bike.x - 0.5, camFocusY + 6, 20);
  started = false; finished = false; ended = false; resultShown = false;
  elapsed = 0; bonusEarned = 0; timeLeft = CURRENT_LEG.timeLimit; finalTime = 0;
  passed = new Set();
  hud.msg.style.display = 'none';
  for (const el of [hud.time, hud.speed, hud.state, hud.dist]) if (el) el.style.display = '';
  if (hintEl) hintEl.style.display = MOBILE ? 'none' : '';   // keep the keyboard hint hidden on touch across restarts
  raceState = 'rollin'; countT = ROLLIN_T; lastCount = ''; jumpRequested = false; finishT = 0;
  bigCount.style.display = 'block'; setCount('3');
  for (const lamp of L.startLamps) lamp.material = L.lampOffMat;
  throttlePrompt.style.opacity = '0'; throttlePrompt.style.animation = 'none';
  blackout.style.opacity = '0';
  showTitle(CURRENT_LEG.name, CURRENT_LEG.subtitle);
  // (re)start the engine loop + music from the top so each attempt tracks its own timing
  Engine.audioEngine?.unlock();
  startSound(engineLoopSound); startSound(bgmSound);
}
// initial resetMission() is deferred until after the camera/loop state is declared (see below)

function fmt(t) { const m = Math.floor(Math.max(0, t) / 60), s = Math.max(0, t) - m * 60; return `${m}:${s.toFixed(1).padStart(4, '0')}`; }
function medalFor(t) { return t <= MEDAL.gold ? 'GOLD' : t <= MEDAL.silver ? 'SILVER' : 'BRONZE'; }
// result screen: same two actions (restart this leg / pick another) regardless of how the
// attempt ended, so the markup + wiring lives in one place
function setResultMsg(headline, restartLabel) {
  hud.msg.innerHTML = `${headline}\n\n<div class="msgActions">`
    + `<button class="primary" id="msgRestart">${restartLabel}</button>`
    + `<button class="secondary" id="msgLevels">LEVELS</button></div>`;
  hud.msg.querySelector('#msgRestart').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); resetMission(); });
  hud.msg.querySelector('#msgLevels').addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); goToLegSelect(); });
}

function updateMission(dt) {
  // cinematic countdown roll-in: the bike creeps toward the line while the gantry lights
  // fill 3-2-1 and the camera dollies in; the clock is frozen until GO.
  if (raceState === 'rollin') {
    countT -= dt;
    const lit = countT > 2 ? 1 : countT > 1 ? 2 : countT > 0 ? 3 : 0;   // F1 light gantry fills
    for (let i = 0; i < L.startLamps.length; i++) L.startLamps[i].material = i < lit ? L.lampOnMat : L.lampOffMat;
    if (countT > 2) setCount('3');
    else if (countT > 1) setCount('2');
    else if (countT > 0) setCount('1');
    else {
      // GO: lights out, clock is armed, hand over to the pulsating-W creep (creep-until-throttle)
      raceState = 'stage';
      setCount('GO');
      for (const lamp of L.startLamps) lamp.material = L.lampOffMat;
      setTimeout(() => { bigCount.style.display = 'none'; }, 550);
    }
    hud.time.textContent = fmt(CURRENT_LEG.timeLimit);
    hud.time.style.color = '#17181a';
    hud.dist.textContent = 'get ready';
    hud.speed.textContent = `${Math.round(bike.v * 3.6)} km/h`;
    hud.state.textContent = 'get ready';
    return;
  }

  // clock starts once the bike crosses the start line (at GO, or whenever the creep drifts across)
  if (!started && bike.x >= startX) started = true;

  if (started && !ended) {
    elapsed += dt;
    for (const c of L.checkpoints) {
      if (!passed.has(c.x) && bike.x >= c.x) { passed.add(c.x); lastCP = c.x; bonusEarned += c.bonus; showFlash(`CHECKPOINT  +${c.bonus}s`, 1200, '#17181a'); sfx?.checkpoint(); }
    }
    timeLeft = CURRENT_LEG.timeLimit + bonusEarned - elapsed;
    if (bike.x >= L.finishX) {
      ended = true; finished = true; finalTime = elapsed; raceState = 'finish'; finishT = 0;
      const prev = parseFloat(localStorage.getItem(BEST_KEY) || 'Infinity');
      const isBest = finalTime < prev; if (isBest) localStorage.setItem(BEST_KEY, finalTime.toFixed(2));
      const medal = medalFor(finalTime);
      setResultMsg(`${medal}   ${fmt(finalTime)}\nbest ${fmt(Math.min(finalTime, prev))}${isBest ? '  ★ new' : ''}${TRIALS ? `\n${crashes ? `crashes ${crashes}` : 'no crashes'}` : ''}`, 'RIDE AGAIN');
    } else if (timeLeft <= 0) {
      ended = true; timeLeft = 0; raceState = 'timeup';
      setResultMsg('TIME UP\nyou ran out of time', 'RETRY');
      hud.msg.style.display = 'block';
    }
  }

  // finish outro: crane out (~2.6s), fade to black (2.6→4.6s), then only the result + restart on black
  if (raceState === 'finish') {
    blackout.style.opacity = String(Math.min(1, Math.max(0, (finishT - 2.6) / 2)));
    if (finishT > 4.6 && !resultShown) {
      resultShown = true;
      for (const el of [hud.time, hud.speed, hud.state, hud.dist, hintEl]) if (el) el.style.display = 'none';
      hud.msg.style.display = 'block';
    }
    return;   // freeze the HUD readout during the outro
  }

  // HUD
  const low = timeLeft < 8 && started;
  hud.time.textContent = fmt(timeLeft);
  hud.time.style.color = raceState === 'timeup' ? '#ff2e2e' : low ? '#ff2e2e' : '#17181a';
  hud.time.style.opacity = low && !ended ? (0.55 + 0.45 * Math.abs(Math.sin(elapsed * 6))) : '1';
  hud.dist.textContent = raceState === 'stage' && !started ? (MOBILE ? 'hit the gas' : 'go on W') : `elapsed ${elapsed.toFixed(1)}s`;
  hud.speed.textContent = `${Math.round(bike.v * 3.6)} km/h`;
  const sname = Object.entries(surfNames).find(([, s]) => s === surfaceAt(bike.x))?.[0];
  hud.state.textContent = raceState === 'stage' ? 'get ready' : (bike.grounded ? (waterAt(bike.x) ? 'water' : (sname || 'road').replace('_', ' ')) : 'air');
}
import { SURFACES } from './level.js';
const surfNames = SURFACES;

// ---------- camera (Trials-style) ----------
// framed a little wider and flatter than a pure Trials camera, so the horizon sits about 40%
// down the screen and the landscape gets the top of the frame
const chasePose = (s01) => ({ dist: 11 + s01 * 3, height: 2.7 + s01 * 0.5, look: 2.3 + s01 * 2.8, fov: 47 + s01 * 5 });
const AIM_Y = 1.55;
const camPos = new Vector3(startX - 0.5, 3, 10);
let camRoll = 0, camFocusY = profile(startX);
// a critically damped follow: starts and stops gently, so the camera never changes speed abruptly
const glide = (o, target, time, dt) => { const w = 2 / time, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), d = o.y - target, t = (o.v + w * d) * dt; o.v = (o.v - w * t) * e; o.y = target + (d + t) * e; return o.y; };
// height of the road as if it had no holes: what the camera follows, so a gap never drags it down
let chaseF = 0; const chaseY = { y: 0, v: 0 }, chaseR = { y: 0, v: 0 };
const roadLine = (x) => on(x).groundLine(x);
// the painted sun's place in the world. Rays are strongest when it stands low and the air is thick
const sunSpot = new Vector3();
function aimSun() {
  const hour = K2K ? (6 + K.km / TOTAL_KM * 24) % 24 : 11, low = Math.exp(-(((hour - 6.5) / 2.2) ** 2)) + Math.exp(-(((hour - 17.5) / 1.8) ** 2));
  sky.computeWorldMatrix(true); Vector3.TransformCoordinatesFromFloatsToRef((560 / 1024 - 0.5) * 3400, (0.5 - 170 / 512) * 900, 0, sky.getWorldMatrix(), sunSpot);
  finish.look.sun = sunSpot; finish.look.day = K2K ? K.d : 1; finish.look.rays = Math.min(1.5, 0.55 + 0.4 * airNow + 0.45 * low);
}
function updateCamera(dt) {
  if (raceState === 'rollin') {
    // cinematic roll-in: the camera TRACKS the bike as it comes in from the far horizon, from a
    // pulled-back/high vista that tightens down to EXACTLY the chase rest pose by GO — so when
    // control hands over (and later when W is pressed) there is no camera jump whatsoever.
    const p = Math.min(1, Math.max(0, (ROLLIN_T - countT) / ROLLIN_T));   // 0 at "3" → 1 at GO
    const e = p * p * (3 - 2 * p);
    // rest pose == the racing chase pose at CREEP speed, so the handoff is exact
    const rest = chasePose(CREEP / 32);
    const dist = 24 - (24 - rest.dist) * e;
    const height = 7.5 - (7.5 - rest.height) * e;
    const lookAhead = 4 - (4 - rest.look) * e;     // 4 (look toward the incoming gantry)
    const gy = profile(renderX);
    camFocusY = gy; camRoll = 0;
    camPos.copyFromFloats(renderX - 0.5, gy + height, dist);   // direct track (no lag) — keeps camPos in sync for 'stage'
    camera.position.copyFrom(camPos);
    camera.setTarget(new Vector3(renderX + lookAhead, gy + AIM_Y, 0));
    camera.rotation.z = 0;
    camera.fov = (50 - (50 - rest.fov) * e) * Math.PI / 180;   // slightly wider vista → 47.41 rest
    return;
  }
  if (raceState === 'finish') {
    // outro: keep the bike framed (tight x-follow) while the view cranes up & back — it shrinks into the vista
    const t = Math.min(1, finishT / 4.6), e = t * t * (3 - 2 * t);
    const gy = Math.max(renderY, profile(renderX));
    camFocusY += (gy - camFocusY) * Math.min(1, dt * 4);
    const dist = 11 + 23 * e, height = 2.7 + 7 * e, lead = 2 + 10 * e;
    camPos.x += ((renderX - 2) - camPos.x) * (1 - Math.exp(-dt * 7));    // tight — bike stays in frame
    camPos.y += ((camFocusY + height) - camPos.y) * (1 - Math.exp(-dt * 3));
    camPos.z += (dist - camPos.z) * (1 - Math.exp(-dt * 3));
    camera.position.copyFrom(camPos);
    camera.setTarget(new Vector3(renderX + lead, camFocusY + AIM_Y, 0));
    camera.rotation.z = 0;
    camera.fov = (47 + 7 * e) * Math.PI / 180;
    return;
  }
  if (K2K && engine.getRenderWidth() < engine.getRenderHeight() * 0.85) {
    // upright phone: sit behind the bike and look down the road, so there is time to see what's coming
    camFocusY = glide(K.camY, roadLine(renderX) + Math.max(0, renderY - roadLine(renderX)) * 0.35, 0.3, dt);
    const ahead = glide(K.camA, roadLine(renderX + 14), 0.35, dt);
    camPos.copyFromFloats(renderX - 12.5, camFocusY + 5.0, 6.2);
    camera.position.copyFrom(camPos);
    camera.setTarget(new Vector3(renderX + 9, camFocusY * 0.6 + ahead * 0.4 + 0.6, 0.1));
    if (shake > 0.004 && !CALM) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; }
    camera.fov = 58 * Math.PI / 180;
    return;
  }
  if (K2K) {
    // the same side-on view as the other rides, easing back as you speed up so there is still
    // about a second of road ahead of you flat out
    const f = Math.min(1, Math.max(0, (bike.v - 14) / 18)); K.camF += (f - K.camF) * (1 - Math.exp(-dt * 2.2)); const q = K.camF;
    camFocusY = glide(K.camY, roadLine(renderX) + Math.max(0, renderY - roadLine(renderX)) * 0.45, 0.28, dt);
    const ahead = glide(K.camA, roadLine(renderX + 12), 0.35, dt);
    camera.position.copyFromFloats(renderX - 0.5, camFocusY + 3.0 + q * 1.3, 12.5 + q * 4.7); camPos.copyFrom(camera.position);
    camera.setTarget(new Vector3(renderX + 4.2 + q * 2.8, camFocusY * 0.7 + ahead * 0.3 + 1.5, 0));
    if (shake > 0.004 && !CALM) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; }
    camera.fov = (48 + q * 3) * Math.PI / 180;
    return;
  }
  // chase. During staging the anchor is pinned at the start line until the bike reaches it,
  // so the bike creeps IN from the left edge and the handoff to the moving chase is seamless
  // (anchor === renderX the instant it crosses, so nothing jumps when W is pressed).
  const anchorX = raceState === 'stage' ? Math.max(startX, renderX) : renderX;
  // framing follows speed gently: landing changes the speed in an instant, the view must not
  if (raceState === 'stage') chaseF = CREEP / 32;
  const s01 = chaseF += (Math.min(1, bike.v / 32) - chaseF) * (1 - Math.exp(-dt * 4));
  const { dist, height, look: lookAhead, fov } = chasePose(s01);
  const focusTarget = Math.max(renderY, profile(anchorX));
  if (chaseY.y !== camFocusY) { chaseY.y = camFocusY; chaseY.v = 0; }      // a respawn or the roll-in placed the camera
  camFocusY = glide(chaseY, focusTarget, 0.34, dt);
  camPos.copyFrom(Vector3.Lerp(camPos, new Vector3(anchorX - 0.5, camFocusY + height, dist), 1 - Math.exp(-dt * 6)));
  camera.position.copyFrom(camPos);
  camera.setTarget(new Vector3(anchorX + lookAhead, camFocusY + AIM_Y, 0));
  const airRoll = bike.grounded ? 0 : Math.max(-0.13, Math.min(0.13, -bike.vy * 0.008));
  chaseR.y = camRoll; camRoll = glide(chaseR, -bike.pitch * 0.16 + airRoll, 0.5, dt);
  camera.rotation.z = camRoll;
  if (shake > 0.004 && !CALM) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; }
  camera.fov = fov * Math.PI / 180;
}

const cloudMat = new StandardMaterial('cloudMat', scene); cloudMat.disableLighting = true; cloudMat.specularColor = Color3.Black(); cloudMat.fogEnabled = false; cloudMat.backFaceCulling = false;
let airNow = 1, airBase = L.groundLine(startX);
const moveClouds = createClouds(scene, cloudMat, MOBILE);
scene.onBeforeRenderObservable.add(() => {
  // move the shadow window in whole steps so shadow edges don't crawl as it travels
  const sx = Math.round((renderX + 6) / 2) * 2, sy = Math.round(L.groundLine(renderX) / 2) * 2;
  sun.position.set(sx - SUN_DIR.x * 80, sy - SUN_DIR.y * 80, -8 - SUN_DIR.z * 80);
  const a = L.atmosphereAt(renderX), k = K2K ? nightFloor() : 1;
  if (K2K) {
    const f = camera.getForwardRay(1).direction, yaw = Math.atan2(f.x, f.z), m = Math.hypot(f.x, f.z);
    sky.position.set(camera.position.x + f.x / m * 640, camera.position.y + 10, camera.position.z + f.z / m * 640); sky.rotation.y = yaw + Math.PI;
    if (engine.getRenderWidth() < engine.getRenderHeight() * 0.85) { a.fogStart *= 0.8; a.fogEnd = Math.min(a.fogEnd, K_APRON + 20); }
  } else { sky.position.set(camera.position.x, camera.position.y + 10, camera.position.z - 640); sky.rotation.y = 0; }
  scene.fogStart = a.fogStart; scene.fogEnd = a.fogEnd; scene.fogColor.copyFromFloats(a.haze[0] * k * 0.98, a.haze[1] * k, a.haze[2] * k * (K2K ? 1.02 : 1));
  { const c = K2K ? 0.15 + 0.85 * K.d : 1; cloudMat.emissiveColor.set(c, c, c); moveClouds(Math.min(0.05, engine.getDeltaTime() / 1000), camera.position); }
  {
    // morning haze on a winter plain burns off by noon and gathers again at dusk
    const hour = K2K ? (6 + K.km / TOTAL_KM * 24) % 24 : 11, burn = K2K ? 0.82 + 0.4 * Math.exp(-(((hour - 7) / 3) ** 2)) + 0.25 * Math.exp(-(((hour - 18.5) / 2) ** 2)) : 0.9;
    airNow += (a.air * burn - airNow) * Math.min(1, engine.getDeltaTime() / 1500); const l = K2K ? 0.175 + 0.825 * K.d : 1;
    air.density = 0.021 * airNow; airBase += (L.groundLine(renderX) - airBase) * Math.min(1, engine.getDeltaTime() / 700); air.base = airBase + 1;
    air.r = a.haze[0] * l * 0.968; air.g = a.haze[1] * l * 0.982; air.b = a.haze[2] * l * 1.012;
  }
  if (stars) { stars.position.copyFrom(sky.position); stars.position.addInPlace(camera.position.subtract(sky.position).scale(0.02)); stars.rotation.y = sky.rotation.y; }
});

// ---------- K2K: one day, one life, the length of India ----------
const K = K2K ? { on: false, stage: 0, km: 0, best: 0, tries: 0, taught: 0, d: 1, still: null, left: 0, next: CITIES[1], late: 0, build: null, home: L, camF: 0, camY: { y: 0, v: 0 }, camA: { y: 0, v: 0 } } : null;
let stars = null, headlight = null, beam = null, lens = null;
const nightFloor = () => 0.24 + 0.76 * K.d;
const kui = K2K ? createK2KUI({ onAgain: () => startK2K(), onMenu: () => goToLegSelect() }) : null;
const store = { get: (k) => { try { return parseFloat(localStorage.getItem(k)) || 0; } catch { return 0; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private browsing: just don't remember */ } } };
const nextHazard = (x) => { let b = null; for (const o of roadThings) if (o.x > x && (!b || o.x < b.x)) b = { x: o.x, kind: o.kind }; for (const w of roadWater) if (w.type === 'gap' && w.x0 > x && (!b || w.x0 < b.x)) b = { x: w.x0, gap: true }; return b; };
if (K2K) {
  trials.mode.hop = K_HOP; trials.mode.help = Infinity;
  headlight = new SpotLight('headlight', new Vector3(0, 0, 0), new Vector3(1, -0.16, 0), 1.7, 22, scene);
  headlight.diffuse = new Color3(1, 0.98, 0.94); headlight.specular = Color3.Black(); headlight.range = 75; headlight.intensity = 0;
  // the visible cone of light
  const t = new DynamicTexture('beamTex', { width: 256, height: 256 }, scene, false), c = t.getContext(), img = c.createImageData(256, 256);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const u = x / 255, half = 0.016 + 0.47 * u, v = Math.abs(y / 255 - 0.5) / half, a = Math.max(0, 1 - v * v) * Math.pow(1 - u, 1.6); img.data.set([255, 255, 255, a * 125], (y * 256 + x) * 4); }
  c.putImageData(img, 0, 0); t.update(); t.hasAlpha = true;
  const m = new StandardMaterial('beam', scene); m.diffuseTexture = t; m.useAlphaFromDiffuseTexture = true; m.disableLighting = true; m.emissiveColor = Color3.White(); m.backFaceCulling = false; m.disableDepthWrite = true; m.fogEnabled = false;
  beam = MeshBuilder.CreatePlane('beam', { width: 11, height: 4.4, sideOrientation: 2 }, scene); beam.material = m; beam.isPickable = false; beam.setEnabled(false);
  // fixed to the bike: the light leaves from the lamp in the nose of the fairing, however the bike is tilted
  const LAMP = [0.63, 0.99], DIP = -0.07;
  beam.parent = susp.sprung; beam.rotation.z = DIP; beam.position.set(LAMP[0] + 5.5 * Math.cos(DIP), LAMP[1] + 5.5 * Math.sin(DIP), 0);
  lens = MeshBuilder.CreateSphere('lens', { diameterX: 0.1, diameterY: 0.14, diameterZ: 0.13, segments: 6 }, scene);
  lens.material = new StandardMaterial('lens', scene); lens.material.disableLighting = true; lens.material.emissiveColor = Color3.White(); lens.material.fogEnabled = false;
  lens.parent = susp.sprung; lens.position.set(LAMP[0] + 0.02, LAMP[1], 0); lens.isPickable = false; lens.setEnabled(false);
  const st = new DynamicTexture('starTex', { width: 2048, height: 1024 }, scene, true), sc = st.getContext(); sc.clearRect(0, 0, 2048, 1024);
  for (let i = 0; i < 520; i++) { sc.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.75})`; const r = Math.random() < 0.08 ? 1.7 : 0.8; sc.beginPath(); sc.ellipse(Math.random() * 2048, Math.random() * 500, r * 0.55, r, 0, 0, 7); sc.fill(); }
  st.update(); st.hasAlpha = true;
  const sm = new StandardMaterial('stars', scene); sm.diffuseTexture = st; sm.useAlphaFromDiffuseTexture = true; sm.disableLighting = true; sm.emissiveColor = Color3.White(); sm.fogEnabled = false; sm.disableDepthWrite = true;
  stars = MeshBuilder.CreatePlane('stars', { width: 3400, height: 900, sideOrientation: 2 }, scene); stars.material = sm; stars.isPickable = false; stars.applyFog = false; stars.setEnabled(false);
}
function lightK2K() {
  const d = K.d = daylightAt(K.km), n = 1 - d;
  hemi.intensity = 0.30 + 0.70 * d; sun.intensity = 0.14 + 0.40 * d;
  sky.material.emissiveTexture.level = 0.13 + 0.87 * d;
  { const k = 0.945 * (0.13 + 0.87 * d); scene.clearColor.set(k, k, k, 1); }
  for (const l of [prevL, L, nextL]) l?.setDaylight(d);
  bikeMats.body.emissiveColor = BIKE_RED.scale(0.34 * n); bikeMats.rider.emissiveColor.set(0.07 * n, 0.07 * n, 0.08 * n);
  headlight.intensity = 6 * Math.max(0, n - 0.25); beam.setEnabled(n > 0.35 && !bike.dead); lens.setEnabled(n > 0.35 && !bike.dead); beam.material.alpha = Math.min(1, (n - 0.35) * 1.6);
  stars.setEnabled(n > 0.5); stars.material.alpha = Math.max(0, (n - 0.5) * 2);
}
// the next stage is built in slices of a few milliseconds while you ride this one
function planNext() {
  const i = K.stage + 1; if (i >= STAGES.length) return;
  const leg = makeStage(i, seed, L.finishX, L.profile(L.finishX));
  K.build = buildLevelSteps(scene, shadows, leg, stageOpts(i, leg));
}
function buildSlice(ms) {
  if (!K.build) return;
  const t = performance.now(); let r;
  do r = K.build.next(); while (!r.done && performance.now() - t < ms);
  if (r.done) { nextL = r.value; K.build = null; nextL.setDaylight(K.d); chain(); }
}
const drop = (l) => { if (!l) return; if (l === K.home) l.setActive(false); else l.dispose(); };
function advanceStage() {
  buildSlice(Infinity);                        // only ever has work left on a very slow device
  drop(prevL); prevL = L; L = nextL; nextL = null; K.stage++; chain(); planNext();
}
// back to Srinagar: the first stage is kept, so trying again is instant
function goHome() {
  if (K.stage === 0 && (nextL || K.build) && todaySeed() === seed) return;      // never left: keep what is already built
  buildSlice(Infinity);
  for (const l of new Set([prevL, L, nextL])) if (l && l !== K.home) l.dispose();
  prevL = nextL = null; L = K.home; K.stage = 0;
  const today = todaySeed();
  if (today !== seed) { seed = today; const leg = makeStage(0, seed); K.home.dispose(); K.home = L = buildLevel(scene, shadows, leg, stageOpts(0, leg)); }
  L.setActive(true); chain(); planNext();
}
function placeK2K(v) {
  bike.reset(); trials.restart(); restoreModel();
  bike.x = startX + 1.5; bike.y = profile(bike.x); bike.pitch = 0; bike.v = v;
  prev = null; acc = 0; slow = 1; jumpRequested = false; renderX = bike.x; renderY = bike.y; camFocusY = bike.y; camRoll = 0;
  camPos.copyFromFloats(bike.x - 0.5, bike.y + 3, 12.5);
  Object.assign(K.camY, { y: bike.y, v: 0 }); Object.assign(K.camA, { y: bike.y, v: 0 });
}
function startK2K() {
  easeOff(); goHome(); smoke.clear(); for (const o of roadThings) if (o.kind === 'rockfall' || o.kind === 'buffalo') resetRock(o);
  debris.clear(); for (const w of loose) { w.live = false; w.m.setEnabled(false); }
  K.best = store.get('nx_tailbone_best'); const key = `nx_tailbone_tries_${seed}`; K.tries = store.get(key) + 1; store.set(key, K.tries);
  K.taught = K.best > 250 ? 9 : 0; K.seen = null; K.slow = store.get('nx_slow_told'); K.bump = null; K.calm = store.get('nx_calm_told'); K.odd = null; K.told = { bough: store.get('nx_told_bough'), buffalo: store.get('nx_told_buffalo') }; K.inSky = null; K.why = ''; K.sky = 0; K.roll = 0; K.wind = 0; K.km = 0; K.on = true; K.still = null; K.won = 0; K.late = 0; K.next = CITIES[1]; K.left = START_BONUS + timeFor(0, CITIES[1].km); ended = finished = resultShown = false;
  placeK2K(V_ROLL); raceState = 'racing';
  for (const el of [hud.time, hud.speed, hud.state, hud.dist, hintEl]) if (el) el.style.display = 'none';
  bigCount.style.display = 'none'; throttlePrompt.style.opacity = '0'; blackout.style.opacity = '0';
  jumpPrompt.textContent = MOBILE ? '▲ JUMP ▲' : '▲ SPACE ▲';
  kui.show(true); lightK2K();
  Engine.audioEngine?.unlock();
  startSound(engineLoopSound); startSound(bgmSound, false);   // the music carries on through every restart
}
function endK2K(won, late = false) {
  const isBest = K.km > K.best; if (isBest) store.set('nx_tailbone_best', K.km.toFixed(1));
  K.on = false; raceState = 'over';
  kui.end(K.still, { km: K.km, best: K.best, isBest, won, late, why: K.why, tries: K.tries });
}
// keep the frame that will go on the picture; must run straight after a render
function keepStill() {
  if (!K2K || K.still || !((bike.dead && deadT >= 0.62) || K.late > 0.5 || K.won)) return;
  const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; c.getContext('2d').drawImage(canvas, 0, 0); K.still = c;
}
const breakerIn = (d) => roadThings.some((o) => (o.kind === 'breaker' || (o.kind === 'buffalo' && o.vz && o.z < 1.8)) && o.x > bike.x && o.x < bike.x + d);
// stones on their way down: the slope, the bounce over the parapet, and where they come to rest
function rollRocks(dt) {
  for (const o of roadThings) {
    if (Math.abs(o.x - bike.x) > 90) continue;
    if (o.kind === 'buffalo') {
      if (!bike.dead || o.vz) walkHerd(o, bike, dt);
      const land = on(o.x), e = Math.min(1, Math.max(0, (Math.abs(o.z) - 2.6) / 1.2)), g0 = land.profile(o.x), g1 = land.groundAt(o.x, Math.sign(o.z) * Math.max(3.4, Math.abs(o.z)));
      o.mesh.position.set(o.x, g0 + (g1 - g0) * e + 0.02 * Math.abs(Math.sin(o.spin * 3.4)), o.z); const going = o.vz && o.z < 9 ? 1 : 0;
      for (const l of o.legs) l.m.rotation.x = going * 0.42 * Math.sin(o.spin * 3.4 + l.ph);
      continue;
    }
    if (o.kind !== 'rockfall') continue;
    if (rollRock(o, bike, dt)) sfx.rocks();
    const land = on(o.x), rest = (z) => { const e = Math.min(1, Math.max(0, (Math.abs(z) - 2.4) / 1.4)); return land.profile(o.x) * (1 - e) + land.groundAt(o.x, Math.sign(z) * Math.max(3.3, Math.abs(z))) * e; };
    const moving = o.vz && o.z < 8.9 ? 1 : 0, hop = moving * 1.0 * Math.abs(Math.sin(o.z * Math.PI / 3.3)) * Math.max(0, 1 - Math.max(0, o.z - 3) / 6);
    o.mesh.position.set(o.x, rest(o.z) + 0.36 + hop, o.z); o.mesh.rotation.x = o.spin;
    for (const b of o.bits) { const z = Math.min(7 + b.dz, o.z + (o.vz ? b.dz : b.dz * 0.4)); b.m.position.set(o.x + b.dx, rest(z) + 0.1 + (moving ? 0.6 * Math.abs(Math.sin(z * 1.7 + b.ph)) : 0), z); b.m.rotation.x = o.spin * 2.4 + b.ph; }
  }
}
// ---------- weather ----------
// everything here belongs to the world and to the bike; the camera and the music never notice
const flakes = K2K ? new ParticleSystem('flakes', MOBILE ? 620 : 1700, scene) : null, blown = [];
if (K2K) {
  flakes.particleTexture = dotTex('flakeTex'); flakes.emitter = new Vector3(0, 0, 0);
  flakes.minSize = 0.1; flakes.maxSize = 0.28; flakes.minLifeTime = 2.2; flakes.maxLifeTime = 3.4; flakes.updateSpeed = 1 / 60;
  flakes.direction1 = new Vector3(-2.4, -3.6, -0.6); flakes.direction2 = new Vector3(-0.6, -2.4, 0.6); flakes.minEmitPower = 1; flakes.maxEmitPower = 1.2;
  flakes.color1 = new Color4(1, 1, 1, 1); flakes.color2 = new Color4(0.97, 0.98, 1, 0.9); flakes.colorDead = new Color4(1, 1, 1, 0.7);
  flakes.blendMode = ParticleSystem.BLENDMODE_STANDARD; flakes.emitRate = 0; flakes.start();
  // dust drawn out into streaks, and leaves torn off along the way
  const t = new DynamicTexture('streakTex', { width: 128, height: 8 }, scene, false), c = t.getContext(), g = c.createLinearGradient(0, 0, 128, 0);
  g.addColorStop(0, 'rgba(255,255,255,0.95)'); g.addColorStop(0.25, 'rgba(255,255,255,0.6)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 8); t.update(); t.hasAlpha = true;
  const sm = new StandardMaterial('streak', scene); sm.diffuseTexture = t; sm.useAlphaFromDiffuseTexture = true; sm.disableLighting = true; sm.backFaceCulling = false; sm.disableDepthWrite = true; sm.specularColor = Color3.Black();
  const lm = new StandardMaterial('blownLeaf', scene); lm.disableLighting = true; lm.backFaceCulling = false; lm.specularColor = Color3.Black();
  for (let i = 0; i < (MOBILE ? 26 : 46); i++) {
    const leaf = i % 3 === 0, m = leaf ? MeshBuilder.CreateDisc('leaf', { radius: 0.1, tessellation: 3, sideOrientation: 2 }, scene) : MeshBuilder.CreatePlane('streak', { width: 2.2 + Math.random() * 3.4, height: 0.035 + Math.random() * 0.045, sideOrientation: 2 }, scene);
    m.material = leaf ? lm : sm; m.isPickable = false; m.setEnabled(false);
    blown.push({ m, leaf, dx: Math.random() * 60, y: 0.15 + Math.random() ** 1.6 * (leaf ? 2.6 : 4.2), z: -8 + Math.random() * 11, v: 15 + Math.random() * 11, ph: Math.random() * 6 });
  }
  blown.mats = [sm, lm];
}
function weather(dt) {
  let snow = 0, wind = 0, sky = null;
  for (const p of roadSky) {
    const a = Math.min(1, Math.max(0, (bike.x - p.x0 + 38) / 26)) * Math.min(1, Math.max(0, (p.x1 + 14 - bike.x) / 14));
    if (p.kind === 'snow') snow = Math.max(snow, a); else wind = Math.max(wind, a);
    if (a > 0) sky = p;
    if (p.reeds && Math.abs(bike.x - p.x0 - 40) < 130) for (const m of p.reeds) m.rotation.z = 0.04 + 0.55 * gustAt(m.position.x * 0.6 + K.sky * 9) + 0.09 * Math.sin(K.sky * 17 + m.position.x);
  }
  K.sky += dt;
  const gy = roadLine(renderX), up = engine.getRenderWidth() < engine.getRenderHeight(), hd = 0.35 + 0.65 * K.d;
  flakes.emitRate = snow * (MOBILE ? 210 : 560); flakes.emitter.copyFromFloats(renderX, gy, 0);
  flakes.minEmitBox.set(up ? -8 : -16, 1, -16); flakes.maxEmitBox.set(up ? 40 : 34, 13, up ? 8 : 6);
  const g = wind * gustAt(bike.x);
  for (const b of blown) {
    const on = wind > 0.02; if (b.m.isEnabled() !== on) b.m.setEnabled(on); if (!on) continue;
    b.x = (b.x ?? renderX + b.dx) - b.v * (0.35 + 0.65 * gustAt(bike.x)) * dt;
    const back = up ? 8 : 18; if (b.x < renderX - back || b.x > renderX + 70) { b.x = renderX + 38 + Math.random() * 14; b.z = -8 + Math.random() * 11; }
    b.m.position.set(b.x, roadLine(b.x) + b.y + (b.leaf ? 0.35 * Math.sin(K.sky * 7 + b.ph) : 0), b.z);
    if (b.leaf) b.m.rotation.set(K.sky * 9 + b.ph, K.sky * 6, b.ph); else b.m.rotation.y = up ? -0.5 : 0;
  }
  if (wind > 0.02) { const c = K.d > 0.5 ? 0.3 : 0.75 * hd + 0.15; blown.mats[0].emissiveColor.set(c, c, c); blown.mats[0].alpha = 0.75 * Math.min(1, g * 1.5); const q = K.d > 0.5 ? 0.2 : 0.5; blown.mats[1].emissiveColor.set(q, q, q); blown.mats[1].alpha = Math.min(1, wind * 2); }
  // the bike: shoved about by the wind, thrown right over if it left the ground
  const inWind = sky?.kind === 'wind' && bike.x > sky.x0 ? 1 : 0, t = K.sky;
  let roll = inWind * gustAt(bike.x) * (0.1 * Math.sin(t * 9.1) + 0.07 * Math.sin(t * 15.7 + 1));
  if (sky?.kind === 'snow' && bike.x > sky.x0) roll = 0.035 * Math.sin(t * 5.3);
  if (bike.tip === 'wind') roll = 1.25 * Math.min(1, bike.tipT / 0.7) ** 1.6;
  if (bike.tip === 'snow') roll = bike.grounded ? 1.3 * Math.min(1, bike.tipT / 0.42) ** 1.3 : 0.12 * Math.sin(t * 14);
  K.roll += (roll - K.roll) * (1 - Math.exp(-dt * 16));
  sfx.weather(g, snow); K.wind = g;
}
function updateK2K(dt, wdt) {
  if (!K.on) return;
  const riding = !bike.dead && !K.late && !K.won;
  if (bike.x >= L.finishX && K.stage < STAGES.length - 1) advanceStage();
  buildSlice(L.finishX - bike.x < 260 ? 12 : MOBILE ? 3 : 4);
  const st = STAGES[K.stage];
  K.km = Math.min(TOTAL_KM, st.km0 + Math.min(1, Math.max(0, (bike.x - L.startX) / (L.finishX - L.startX))) * (st.km1 - st.km0));
  // hands off it rolls along; W makes up time, S buys time to think
  const m = trials.mode;
  if (K.late) { m.cruise = 0.01; m.rate = 1.5; } else if (input.brake) { m.cruise = V_SLOW; m.rate = 2.2; } else if (input.throttle) { m.cruise = vMaxFor(K.km); m.rate = 0.75; } else { m.cruise = V_ROLL; m.rate = breakerIn(45) ? 1.6 : 0.7; }     // hands off near a speed breaker, the rider covers the brake
  const sky = !K.late && patchAt(roadSky, bike.x);
  if (sky) { [m.cruise, m.rate] = weatherPace(sky, bike.x, input.throttle, input.brake); if (bike.tip && bike.grounded) { m.cruise = 3; m.rate = 1.5; } }
  m.early = earlyFor(K.km, bike.v);
  if (K.taught < 4) { const h = nextHazard(bike.x); if (K.seen && (!h || h.x !== K.seen)) K.taught++; K.seen = h ? h.x : null; }
  if (K.slow < 3) { const b = roadThings.find((o) => o.kind === 'breaker' && o.x > bike.x - 1 && o.x < bike.x + 45); if (K.bump && b?.x !== K.bump) { K.slow++; store.set('nx_slow_told', K.slow); } K.bump = b?.x || null; }
  if (riding) {
    K.left -= wdt * (sky ? PATCH_CLOCK : 1);
    if (K.km >= K.next.km) {
      kui.passed(K.next.name, K.next.km, Math.max(0, K.left)); sfx.checkpoint();
      if (K.next.km >= TOTAL_KM) K.won = 0.001;
      else { const from = K.next.km; K.next = cityAfter(from); K.left = Math.min(BANK, Math.max(0, K.left)) + timeFor(from, K.next.km); }
    } else if (K.left <= 0) { K.left = 0; K.late = 0.001; }
  }
  rollRocks(wdt); weather(wdt);
  lightK2K();
  kui.update(K.km, K.best, K.d < 0.55, K.left, K.next);
  if (bike.dead) { if (deadT > 1.75 && K.still) endK2K(false); return; }
  if (K.late) { K.late += dt; if (K.late > 2 && K.still) endK2K(false, true); }
  if (K.won) { K.won += dt; if (K.won > 0.6 && K.still) { K.km = TOTAL_KM; endK2K(true); } }
}

// ---------- loop ----------
const NO_INPUT = { throttle: false, brake: true, steer: 0 };
const FULL = { throttle: true, brake: false, steer: 0 };     // finish outro: auto-ride off
const PHYS_DT = 1 / 120;
let acc = 0, prev = null;       // prev: the physics state before the latest step, for smooth drawing between steps
let renderX = startX - APPROACH_D, renderY = 0, renderZ = 0;    // interpolated render position (mesh + camera track this)
const shot = () => ({ x: bike.x, y: bike.y, z: bike.z || 0, p: bike.pitch, b: bike.bump, w: bike.wheelAngle });
function frame(dt) {
  updateSlow(dt);
  if (K2K) input.steer = Math.max(-1, Math.min(1, keySteer + tiltSteer));
  const wdt = TRIALS ? dt * slow : dt;              // world time: slow motion slows the clock too
  if (TRIALS && bike.dead) {
    deadT += dt;
    if (!K2K && raceState === 'racing' && deadT > WRECK_T) trialsRespawn();
  }
  if (K2K) updateK2K(dt, wdt); else updateMission(wdt);                                // advance countdown / race state / HUD first
  if (raceState === 'stage' && input.throttle) raceState = 'racing';   // hit or hold W → take off (works through GO)
  if (raceState === 'finish') finishT += dt;
  const racing = raceState === 'racing';            // player has control
  const riding = racing || raceState === 'finish';  // bike moving under power (fx active)
  if (raceState === 'rollin' || raceState === 'stage') {
    if (raceState === 'rollin') rollinBike(dt);     // decelerating cinematic roll-in from the far horizon
    else creepBike(dt);                             // post-GO constant creep until the player throttles
    renderX = bike.x; renderY = bike.y; renderZ = bike.z || 0;
    syncModel(bike.x, bike.y, bike.pitch, 0, bike.wheelAngle, renderZ);
  } else {
    if (!racing) jumpRequested = false;             // no hopping after the end
    const drive = raceState === 'finish' ? FULL : racing ? input : NO_INPUT;
    acc += wdt;
    // fixed-timestep physics drawn between its last two states, so motion stays smooth at any
    // refresh rate, including slow motion where many frames contain no physics step at all
    while (acc >= PHYS_DT) {
      prev = shot();
      if (TRIALS) { trials.step(PHYS_DT, drive, jumpRequested); jumpRequested = false; bike.wheelAngle -= ((bike.grounded ? bike.v : bike.vx) / WHEEL_RADIUS) * PHYS_DT; }
      else stepBike(PHYS_DT, drive);
      acc -= PHYS_DT;
    }
    const cur = shot(), q = prev && Math.abs(cur.x - prev.x) < 3 ? acc / PHYS_DT : 1, o = prev || cur;   // no blending across a respawn
    const mix = (k) => o[k] + (cur[k] - o[k]) * q;
    const rX = mix('x'), rY = mix('y'), rZ = mix('z');
    renderX = rX; renderY = rY; renderZ = rZ;
    syncModel(rX, rY, mix('p'), mix('b'), mix('w'), rZ);
  }
  L.update(wdt, renderX, K2K ? K.wind : 0);
  if (TRIALS) {
    updateTrialsFx(dt, wdt);
    splash.updateSpeed = 0.02 * slow;
    sfx.ride({ v: bike.v || bike.vx, air: !bike.grounded, surface: L.surfNameAt(bike.x), on: raceState !== 'timeup' && !resultShown && !bike.dead });
  }
  updateAudio(bike.v, bike.grounded, raceState !== 'timeup' && !resultShown);
  const surf = surfaceAt(bike.x);
  const loose = surf.bump > 0.02 || surf.drag > 1 || surf.grip < 0.75 ? 1 : 0.25;
  // loose ground is thrown up by the back wheel; clean tarmac gives nothing
  if (riding && bike.grounded && bike.v > 7 && !bike.inFord && loose === 1) { dustRun += bike.v * wdt; if (dustRun > (MOBILE ? 1.3 : 0.7)) { dustRun = 0; smoke.kick(bike.x - 0.75, profile(bike.x - 0.75), 1, dustTone(), 0.55 + bike.v / 40); } }
  smoke.update(wdt, roadFires, renderX, K2K ? K.wind : 0, K2K ? K.d : 1);
  const wzs = waterAt(bike.x);
  if (riding && wzs && wzs.type === 'ford' && bike.grounded && bike.v > 2) {
    splash.emitter.copyFromFloats(bike.x + 0.35, wzs.waterY + 0.1, 0);
    splash.emitRate = Math.min(340, bike.v * 22);
  } else {
    splash.emitRate = 0;
  }
  let nearGap = false;
  if (!K2K) for (const gp of L.waterZones) if (gp.type === 'gap' && bike.x > gp.x0 - (TRIALS ? TUNE.EARLY : 9) && bike.x < gp.x0 + 1 && bike.grounded) nearGap = true;
  if (!K2K && bike.grounded && !bike.dead) for (const o of L.obstacles) { const d = o.x - bike.x; if (d > 2 && d < bike.v * 0.5) nearGap = true; }
  if (K2K && racing && K.taught < 4) {            // the first few hazards of a first ride say when
    const h = nextHazard(bike.x), d = h ? h.x - bike.x : 99;
    nearGap = bike.grounded && !bike.dead && d > 2 && d < bike.v * (h.gap ? 0.5 : 0.48) && !['breaker', 'bough', 'buffalo'].includes(h.kind);
  }
  let calm = false;
  if (K2K && racing) {                            // the first few times, say what the weather wants
    const p = roadSky.find((q) => bike.x > q.x0 - 14 && bike.x < q.x1);
    if (p !== K.inSky) { if (K.inSky && !bike.dead) { K.calm++; store.set('nx_calm_told', K.calm); } K.inSky = p; }
    calm = !!p && K.calm < 4 && !bike.dead && !bike.tip && bike.x < p.x0 + 30;
  }
  if (K2K && racing) {                            // the first few speed breakers say slow down
    const slowDown = K.slow < 3 && K.bump && bike.v > HUMP.v && !bike.dead && K.bump - bike.x < bike.v * 1.35;
    // and the first few banyans and buffaloes
    const odd = roadThings.find((o) => (o.kind === 'bough' || o.kind === 'buffalo') && o.x > bike.x - 1 && o.x < bike.x + bike.v * 1.7);
    if (K.odd && odd !== K.odd && !bike.dead) { const k = K.odd.kind; K.told[k]++; store.set('nx_told_' + k, K.told[k]); }
    K.odd = odd || null;
    const duck = odd?.kind === 'bough' && K.told.bough < 3 && !bike.dead, wait = odd?.kind === 'buffalo' && K.told.buffalo < 3 && odd.z < 1.6 && bike.v > V_ROLL + 1 && !bike.dead;
    if (slowDown || calm || duck || wait) nearGap = true;
    jumpPrompt.textContent = calm || duck ? "DON'T JUMP" : slowDown || wait ? (MOBILE ? '▼ LET GO OF GAS ▼' : '▼ S TO SLOW ▼') : MOBILE ? '▲ JUMP ▲' : '▲ SPACE ▲';
  }
  jumpPrompt.style.opacity = (racing && nearGap) ? '1' : '0';
  // pulsating "W" throttle prompt: flashes through the whole post-GO creep until the player takes off
  const showW = raceState === 'stage';
  if (showW) {
    if (throttlePrompt.style.animation === 'none' || !throttlePrompt.style.animation) {
      throttlePrompt.style.animation = 'nxpulse 0.7s ease-in-out infinite';
    }
    throttlePrompt.style.opacity = '1';
    throttlePrompt.style.color = '#ff2e2e';   // hero red — the one call to action
  } else {
    throttlePrompt.style.opacity = '0';
    throttlePrompt.style.animation = 'none';
  }
  if (K2K) { headlight.position.set(renderX + 0.9, renderY + 2.6, 0); headlight.direction.set(Math.cos(bike.pitch), Math.sin(bike.pitch) - 0.2, -0.05); }
  updateCamera(dt); aimSun(); finish.update(dt);
  scene.render();
  keepStill();
}
// everything above is ready: swap "Loading" for the button that starts the ride
const startScreen = document.getElementById('startScreen');
const startLoadingEl = document.getElementById('startLoading');
const startBtn = document.getElementById('startBtn');
const k2kBtn = document.getElementById('k2kBtn');
startLoadingEl.style.display = 'none';
if (!K2K) { startBtn.style.display = 'block'; startBtn.focus({ preventScroll: true }); }
k2kBtn.disabled = false; document.getElementById('k2kGo').textContent = 'Ride';
k2kBtn.addEventListener('click', () => { window.__requestTiltPermission?.(); beginRace(); });
document.getElementById('allRides').addEventListener('click', (e) => { e.preventDefault(); goToLegSelect(); });
function beginRace() {
  if (startScreen) startScreen.style.display = 'none';
  document.body.classList.add('riding');
  resetMission();       // now that camPos / renderX / acc are declared, arm the opening state (also starts engineLoop + bgm)
  // the physics/render loop reads mission state (checkpoints, elapsed, etc.) that only
  // exists after resetMission() runs, so it doesn't start until here
  engine.runRenderLoop(() => frame(Math.min(engine.getDeltaTime() / 1000, 0.05)));
}
startBtn?.addEventListener('click', beginRace, { once: true });
window.addEventListener('resize', () => engine.resize());


window.__nx = {
  scene, camera, engine, bike, input, get L() { return L; }, k: K, advance1: () => advanceStage(), on, get road() { return { roadWater, roadThings }; },
  advance: (sec) => { const n = Math.round(sec / PHYS_DT); for (let i = 0; i < n; i++) frame(PHYS_DT); },
  sky: [flakes], smoke, finish, susp, trials, slow: () => slow, stats: () => ({ crashes }),
  state: () => ({ raceState, elapsed, timeLeft, bonusEarned, finished, ended, x: bike.x }),
};

// ---------- touch controls (mobile) — drive the SAME input object / flags as the keyboard ----------
// Placed at the end so every referenced binding (hud, input, jumpRequested, resetMission, ended) exists.
// Minimal layout: JUMP (left) · THROTTLE/GAS (right) · ⟳ restart (bottom-center).
// Pointer events → multi-touch (gas + jump) works; mouse still fine on hybrid devices.
if (K2K) {
  // left half of the screen hops, right half is the gas; a mouse click just hops
  const gas = new Set(), pad = {};
  if (MOBILE) {
    const st = document.createElement('style');
    st.textContent = '.kpad{position:fixed;bottom:calc(env(safe-area-inset-bottom,0px) + 26px);width:92px;height:92px;border-radius:50%;border:2px solid currentColor;display:none;align-items:center;justify-content:center;font:700 16px monospace;z-index:6;pointer-events:none;color:#17181a;background:rgba(237,238,240,0.28)}body.riding .kpad{display:flex}.kpad.night{color:#f2f2f2;background:rgba(20,20,22,0.3)}.kpad.down{background:rgba(255,46,46,0.35)}#kHop{left:22px}#kGas{right:22px;color:#ff2e2e}';
    document.head.appendChild(st);
    for (const [id, t] of [['kHop', 'JUMP'], ['kGas', 'GAS']]) { const d = document.createElement('div'); d.className = 'kpad'; d.id = id; d.textContent = t; document.body.appendChild(d); pad[id] = d; }
    setInterval(() => pad.kHop.classList.toggle('night', K.d < 0.55), 500);
  }
  window.addEventListener('pointerdown', (e) => {
    if (raceState !== 'racing' || e.target.closest?.('button,a')) return;
    e.preventDefault();
    if (e.pointerType !== 'mouse' && e.clientX > innerWidth / 2) { gas.add(e.pointerId); input.throttle = true; pad.kGas?.classList.add('down'); } else { jumpRequested = true; pad.kHop?.classList.add('down'); setTimeout(() => pad.kHop?.classList.remove('down'), 120); }
  });
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, (e) => { if (gas.delete(e.pointerId) && !gas.size) { input.throttle = false; pad.kGas?.classList.remove('down'); } });
  window.addEventListener('blur', () => { gas.clear(); input.throttle = input.brake = false; });
}
if (MOBILE && !K2K) {
  const style = document.createElement('style');
  style.textContent = `
    #touch { position:fixed; inset:0; z-index:7; pointer-events:none;
      font-family:monospace; touch-action:none; user-select:none; -webkit-user-select:none; }
    #touch .btn { position:absolute; pointer-events:auto; touch-action:none;
      display:flex; align-items:center; justify-content:center; text-align:center; line-height:1;
      border-radius:50%; border:2px solid rgba(23,24,26,0.5); background:rgba(237,238,240,0.32);
      color:#17181a; font-weight:700; letter-spacing:0.06em; backdrop-filter:blur(2px);
      transition:transform 0.06s, background 0.06s; }
    #touch .btn.pressed { transform:scale(0.92); background:rgba(23,24,26,0.22); }
    #touch .lg { width:19vmin; height:19vmin; font-size:4.4vmin; }
    #touch .go  { border-color:#ff2e2e; color:#ff2e2e; }   /* throttle = the hero call-to-action */
    #touch #tThrottle { right:calc(env(safe-area-inset-right,0px) + 4vmin); bottom:9vmin; }
    #touch #tJump     { left:calc(env(safe-area-inset-left,0px) + 4vmin);  bottom:9vmin; }
    #touch #tRestart  { bottom:calc(env(safe-area-inset-bottom,0px) + 3vmin); left:calc(50% - 4.5vmin);
      width:9vmin; height:9vmin; font-size:5vmin; }
    /* the ⟳ glyph carries its own top-heavy metrics — nudge it to sit dead-centre in the circle */
    #touch #tRestart span { display:block; line-height:1; transform:translateY(-2%); }`;
  document.head.appendChild(style);

  const pad = document.createElement('div');
  pad.id = 'touch';
  pad.innerHTML =
    `<div class="btn lg go" id="tThrottle">GAS</div>
     <div class="btn lg" id="tJump">JUMP</div>
     <div class="btn" id="tRestart"><span>&#8635;</span></div>`;
  document.body.appendChild(pad);

  const hold = (id, on, off) => {
    const el = pad.querySelector(id);
    const down = (e) => { e.preventDefault(); el.setPointerCapture?.(e.pointerId); el.classList.add('pressed'); on(); };
    const up = (e) => { e.preventDefault(); el.classList.remove('pressed'); off(); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  hold('#tThrottle', () => { input.throttle = true; }, () => { input.throttle = false; });
  hold('#tJump', () => { jumpRequested = true; }, () => {});
  pad.querySelector('#tRestart').addEventListener('pointerdown', (e) => { e.preventDefault(); resetMission(); });
  // tapping the results card also restarts on touch; hide the keyboard hint too
  hud.msg.style.pointerEvents = 'auto';
  hud.msg.addEventListener('pointerdown', (e) => { if (ended) { e.preventDefault(); resetMission(); } });
  if (hintEl) hintEl.style.display = 'none';
}
