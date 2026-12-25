import {
  Engine, Scene, Color3, Color4, Vector3, FreeCamera, Quaternion,
  HemisphericLight, DirectionalLight, ShadowGenerator,
  MeshBuilder, StandardMaterial, SceneLoader,
  ParticleSystem, DynamicTexture, Sound, TransformNode,
} from '@babylonjs/core';
import '@babylonjs/loaders/glTF';
import { LEG_CREEKS, LEG_PUNE, LEG_GHATS, LEG_VALLEY, LEG_KAAS, LEG_FULL } from './level.js';
import { buildLevel } from './world.js';
import { createTrials, wrap, TUNE } from './trials.js';
import { createDebris, sampleShape } from './debris.js';
import { createRiderRig } from './riderRig.js';
import { splitWheel } from './wheels.js';
import { createSfx } from './sfx.js';

// ---------- leg selection ----------
// resolved before any Babylon object is constructed, since the whole scene is built once at
// module load; the Start screen's leg picker just navigates to the right ?leg= URL.
const LEGS = { [LEG_PUNE.id]: LEG_PUNE, [LEG_GHATS.id]: LEG_GHATS, [LEG_VALLEY.id]: LEG_VALLEY, [LEG_KAAS.id]: LEG_KAAS, [LEG_CREEKS.id]: LEG_CREEKS, [LEG_FULL.id]: LEG_FULL };
const DEFAULT_LEG_ID = 'pune';   // leg 1 is the natural entry point / tutorial
const legIdParam = new URLSearchParams(location.search).get('leg');
const CURRENT_LEG_ID = LEGS[legIdParam] ? legIdParam : DEFAULT_LEG_ID;
const CURRENT_LEG = LEGS[CURRENT_LEG_ID];
const TRIALS = CURRENT_LEG.rules === 'trials';
document.querySelectorAll('#legPicker .legBtn').forEach((el) => {
  const params = new URLSearchParams(location.search);
  params.set('leg', el.dataset.leg);
  el.href = `?${params.toString()}`;   // preserves e.g. ?touch=1 across leg switches
  el.classList.toggle('active', el.dataset.leg === CURRENT_LEG_ID);
});
// back to the Start screen's leg picker (drops ?leg so it re-renders that choice, keeps
// everything else e.g. ?touch=1) — a full reload, since the scene is only ever built once
function goToLegSelect() {
  const params = new URLSearchParams(location.search);
  params.delete('leg');
  params.delete('auto');   // don't carry the Full Run shortcut's auto-start flag back to the picker
  const qs = params.toString();
  location.href = qs ? `?${qs}` : location.pathname;
}

const WORLD_BG = Color3.FromHexString('#edeef0');
const BIKE_RED = Color3.FromHexString('#e12b2b');
const BLACK = Color3.FromHexString('#17181a');
const G = 12;
const WHEEL_RADIUS = 0.375;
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
scene.clearColor = Color4.FromColor3(WORLD_BG, 1);
scene.fogMode = Scene.FOGMODE_LINEAR;
scene.fogColor = WORLD_BG.clone();   // distance and tint are set per place, every frame

const camera = new FreeCamera('cam', new Vector3(-180, 3, 10), scene);
camera.fov = 47 * Math.PI / 180;
camera.maxZ = 1800;

// Light levels are balanced so sunlit ground lands just under pure white: overexposing it is
// what used to flatten every surface into the same blank sheet.
const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), scene);
hemi.intensity = 1; hemi.diffuse = new Color3(0.60, 0.61, 0.63); hemi.groundColor = new Color3(0.36, 0.37, 0.40); hemi.specular = Color3.Black();
const SUN_DIR = new Vector3(-0.62, -0.72, -0.42).normalize();
const sun = new DirectionalLight('sun', SUN_DIR, scene);
sun.intensity = 0.54;
const shadows = new ShadowGenerator(MOBILE ? 1024 : 2048, sun);
shadows.usePercentageCloserFiltering = true;
shadows.filteringQuality = MOBILE ? ShadowGenerator.QUALITY_LOW : ShadowGenerator.QUALITY_HIGH;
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
const sky = MeshBuilder.CreatePlane('sky', { width: 3400, height: 900, sideOrientation: 2 }, scene);
{
  const skyTex = new DynamicTexture('sky', { width: 1024, height: 512 }, scene, false);
  const c = skyTex.getContext();
  const grad = c.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#b9bdc3'); grad.addColorStop(0.26, '#d0d3d7'); grad.addColorStop(0.42, '#ecedee'); grad.addColorStop(0.52, '#f4f4f4'); grad.addColorStop(1.0, '#f1f1f1');
  c.fillStyle = grad; c.fillRect(0, 0, 1024, 512);
  const halo = c.createRadialGradient(560, 170, 0, 560, 170, 90);
  halo.addColorStop(0, 'rgba(255,255,255,0.75)'); halo.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = halo; c.fillRect(0, 0, 1024, 512);
  c.fillStyle = '#ffffff'; c.beginPath(); c.ellipse(560, 170, 7, 13.2, 0, 0, 7); c.fill();
  skyTex.update();
  const skyMat = new StandardMaterial('skyMat', scene);
  skyMat.emissiveTexture = skyTex; skyMat.disableLighting = true; skyMat.fogEnabled = false; skyMat.specularColor = Color3.Black(); skyMat.diffuseColor = Color3.Black();
  sky.material = skyMat; sky.isPickable = false; sky.applyFog = false;
}

// ---------- build the leg ----------
const L = buildLevel(scene, shadows, CURRENT_LEG, { mobile: MOBILE });
const { profile, slopeAt, surfaceAt, waterAt, startX, finishX } = L;

// ---------- bike model ----------
const bikeMats = {
  body: flatMat('bikeBody', BIKE_RED, 0.25),
  tire: flatMat('tire', BLACK, 0.05),
  rider: flatMat('rider', BLACK, 0.15),
};
function flatMat(name, color, spec = 0) {
  const m = new StandardMaterial(name, scene);
  m.diffuseColor = color; m.specularColor = new Color3(spec, spec, spec);
  return m;
}
const meshes = (await SceneLoader.ImportMeshAsync(null, '/', 'rider25.glb', scene)).meshes;
let wheelF = null, wheelR = null, model = null, bodyMesh = null, riderMesh = null;
for (const m of meshes) {
  if (m.getTotalVertices && m.getTotalVertices() > 0) {
    m.material = /wheel/i.test(m.name) ? bikeMats.tire : /rider/i.test(m.name) ? bikeMats.rider : bikeMats.body;
    m.receiveShadows = true; shadows.addShadowCaster(m);
  }
  if (/wheelF/i.test(m.name)) wheelF = m;
  if (/wheelR/i.test(m.name)) wheelR = m;
  if (/^body/i.test(m.name)) bodyMesh = m;
  if (/^rider/i.test(m.name)) riderMesh = m;
  if (m.name === '__root__') model = m;
}
// turn only the real tyres; the fork, mudguard and swingarm stay with the frame
const frameParts = [wheelF, wheelR];
wheelF = splitWheel(wheelF, 'F', scene); wheelR = splitWheel(wheelR, 'R', scene);
for (const w of [wheelF, wheelR]) { w.receiveShadows = true; shadows.addShadowCaster(w); }

// ---------- particles: dust + splash ----------
function dotTex(name) {
  const t = new DynamicTexture(name, 64, scene, false);
  const c = t.getContext();
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, 64, 64); t.update();
  return t;
}
const dust = new ParticleSystem('dust', MOBILE ? 220 : 400, scene);
dust.particleTexture = dotTex('dustTex');
dust.emitter = new Vector3(startX, 0, 0);
dust.minEmitBox = new Vector3(-0.12, 0, -0.12); dust.maxEmitBox = new Vector3(0.12, 0.08, 0.12);
dust.color1 = new Color4(0.72, 0.74, 0.77, 0.75); dust.color2 = new Color4(0.60, 0.62, 0.66, 0.55);
dust.colorDead = new Color4(0.78, 0.80, 0.83, 0);
dust.minSize = 0.18; dust.maxSize = 0.8; dust.minLifeTime = 0.3; dust.maxLifeTime = 0.7;
dust.emitRate = 0; dust.blendMode = ParticleSystem.BLENDMODE_STANDARD;
dust.gravity = new Vector3(0, 1.0, 0);
dust.direction1 = new Vector3(-2.0, 0.5, -0.3); dust.direction2 = new Vector3(-0.6, 1.4, 0.3);
dust.minEmitPower = 0.5; dust.maxEmitPower = 1.6; dust.updateSpeed = 0.02;
dust.start();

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
const engineLoopSound = new Sound('engineLoop', '/audio/engine-loop.mp3', scene, null, { loop: true, autoplay: false, volume: 0.25 });
// per-leg mix: each leg points `src` at its own pre-cut clip (falling back to the original
// shared file if a leg omits it); offset/length are optional — omit them to just loop the
// clip's own full length — while playbackRate and volume give extra character on top
const bgmConf = { src: '/audio/bgm.mp3', rate: 1.0, volume: 0.3, ...CURRENT_LEG.bgm };
const bgmSound = new Sound('bgm', bgmConf.src, scene, null, {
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
      // revs follow the throttle hand: they flare in the air and when the tyre spins, and sag in slow motion
      const gas = input.throttle && active && !bike.dead ? 1 : 0;
      const want = 0.7 + speedFrac * 0.75 + gas * (0.18 + (grounded ? bike.spin * 0.55 : 0.3));
      revs += (want - revs) * 0.12;
      engineLoopSound.setPlaybackRate(revs * (0.5 + 0.5 * slow));
    } else engineLoopSound.setPlaybackRate(0.75 + speedFrac * 1.1);
    let vol = 0.25;
    if (!grounded) vol *= 0.4;   // airborne: duck the engine while the bike is off the ground
    engineLoopSound.setVolume(active && !bike.dead ? vol : 0);
  }
  if (bgmSound.isReady() && bgmSound.isPlaying) {
    bgmSound.setVolume(active ? bgmConf.volume : 0);
    if (TRIALS) bgmSound.setPlaybackRate(bgmConf.rate * (0.55 + 0.45 * slow));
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

// ---------- trials: crashes, landings and slow motion (legs with rules: 'trials') ----------
let slow = 1;                // how fast the world runs: 1 is normal, lower is slow motion
let revs = 0.8, deadT = 0, hitStop = 0, wantRespawn = false, shake = 0, punch = 0, wasSlow = false;
let crashes = 0, cleans = 0, jumps = 0;
const susp = { y: 0, v: 0 };
const CALM = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const AIR_SLOW = 0.36;
const poseMatrix = (px, py, a) => (p) => { const c = Math.cos(a), s = Math.sin(a); return [px + p[0] * c - p[1] * s, py + p[0] * s + p[1] * c, p[2]]; };
const trials = TRIALS ? createTrials(L, bike, {
  launch() { sfx.hop(); },
  land(kind, impact, air) {
    susp.v -= Math.min(3.4, impact * 0.42); rig.impact(Math.min(1.2, impact / 7));
    if (air > 0.32) { jumps++; sfx.land(impact); shake = Math.min(0.32, impact * 0.028); dust.manualEmitCount = Math.round(18 + impact * 7); }
    if (kind === 'clean') { cleans++; punch = 1; sfx.clean(bike.chain); showFlash(bike.chain > 1 ? `CLEAN ×${bike.chain}` : 'CLEAN', 700, '#17181a'); }
    if (kind === 'rough') { sfx.rough(); showFlash('ROUGH', 700, '#6b6d70'); }
  },
  crash(reason) {
    crashes++; ghost.a = 0; deadT = 0; hitStop = 0.09; wantRespawn = false; shake = 0.6;
    const vx = bike.grounded ? bike.v * Math.cos(bike.pitch) : bike.vx, vy = bike.grounded ? bike.v * Math.sin(bike.pitch) : bike.vy;
    const a = bike.pitch + bike.lift, place = poseMatrix(bike.x, bike.y + 0.02, a);
    debris.burst('red', bodyPoints.map(place), [vx, Math.max(vy, 0)], 2.6, 0.18);
    for (const m of [bodyMesh, wheelF, wheelR, ...frameParts]) m.setEnabled(false);
    loose.forEach((w, i) => { const p = place([i ? -0.69 : 0.69, 0.375, 0]); w.m.setEnabled(true); w.live = true; w.p = [p[0], p[1] + 0.1, 0]; w.v = [vx * (0.55 + 0.35 * (1 - i)), 3 + Math.random() * 2.4, (i ? -1 : 1) * (0.6 + Math.random())]; });
    const h = place([-0.15, 1.05, 0]);
    Object.assign(thrown, { live: true, p: [h[0], Math.max(h[1], profile(h[0]) + 1.15), 0], v: [vx * 0.9 + 2, 5.2, 0.7], a: Math.min(a, 0.5), w: -5.2 });
    rig.thrown(true); riderMesh.parent = thrownNode; riderMesh.position.set(0.15, -1.05, 0);
    if (reason === 'INTO THE GORGE') { doSplash(bike.x, bike.y); sfx.splash(); }
    sfx.crash(); showFlash(reason, 1100, '#ff2e2e');
    bike.v = 0; bike.vx = 0; bike.vy = 0;
  },
}) : null;
const rig = TRIALS ? createRiderRig(riderMesh, scene) : null;
const bodyPoints = TRIALS ? sampleShape(bodyMesh, 0.15) : null;
const riderPoints = TRIALS ? sampleShape(riderMesh, 0.17).filter((p) => p[0] < 0.1 || p[1] > 1) : null;
const debris = TRIALS ? createDebris(scene, shadows, L.groundAt, { red: shardMat('shardRed', BIKE_RED, 0.22), black: shardMat('shardBlack', BLACK, 0) }) : null;
function shardMat(name, color, glow) { const m = flatMat(name, color, 0.3); m.emissiveColor = color.scale(glow); m.backFaceCulling = false; return m; }
const thrown = { live: false }, thrownNode = TRIALS ? new TransformNode('thrown', scene) : null;
const loose = TRIALS ? [wheelF, wheelR].map((w) => { const m = w.clone('looseWheel'); m.parent = null; m.setEnabled(false); shadows.addShadowCaster(m); return { m, live: false }; }) : [];
// where you are about to land: line the bike up with this outline. Red means it will hurt.
let ghost = null;
if (TRIALS) {
  const mat = new StandardMaterial('ghost', scene);
  mat.disableLighting = true; mat.alpha = 0.2; mat.needDepthPrePass = true; mat.fogEnabled = false; mat.diffuseColor = Color3.Black(); mat.specularColor = Color3.Black();
  const root = new TransformNode('ghostRoot', scene);
  for (const w of [bodyMesh, wheelF, wheelR, ...frameParts]) { const m = w.clone('ghostPart', root); m.material = mat; m.receiveShadows = false; m.isPickable = false; }
  root.setEnabled(false);
  ghost = { root, mat, a: 0 };
}

// how fast the world should run this frame, from what the bike is doing
function updateSlow(dt) {
  if (!TRIALS) return;
  let want = 1, rate = 16;
  if (bike.dead) { want = hitStop > 0 ? 0.03 : deadT < 0.55 ? 0.24 : 0.8; rate = hitStop > 0 ? 90 : 12; hitStop -= dt; }
  else if (raceState === 'racing' && !bike.grounded && bike.landing && bike.airTotal > 0.42) {
    // full speed off the lip and full speed into the ground: only the middle is slow
    if (bike.airT > 0.05 && bike.landing.t > 0.1) want = AIR_SLOW;
    rate = want < 1 ? 13 : 26;
  }
  slow += (want - slow) * (1 - Math.exp(-dt * rate));
  if (want === 1 && slow > 0.985) slow = 1;
  const isSlow = !bike.dead && want < 1;
  if (isSlow !== wasSlow) { if (isSlow) sfx.slowIn(); else if (!bike.dead) sfx.slowOut(); wasSlow = isSlow; }
}
function trialsRespawn() {
  bike.reset(); trials.reset();
  bike.x = lastCP; bike.y = profile(lastCP); bike.pitch = Math.atan(slopeAt(lastCP)); bike.v = TUNE.RESPAWN_V;
  restoreModel(); jumpRequested = false; prev = null; slow = 1;
  renderX = bike.x; renderY = bike.y; camFocusY = bike.y; camRoll = 0; camPos.copyFromFloats(bike.x - 0.5, bike.y + 2.9, 11.6);
  sfx.respawn();
}
function restoreModel() {
  for (const m of [bodyMesh, wheelF, wheelR, ...frameParts]) m.setEnabled(true);
  for (const w of loose) { w.live = false; w.m.setEnabled(false); }
  thrown.live = false; riderMesh.setEnabled(true); riderMesh.parent = bodyMesh.parent; riderMesh.position.set(0, 0, 0);
  rig.thrown(false); rig.snap(); susp.y = 0; susp.v = 0; shake = 0;
}
// everything that reacts: suspension, rider, wreckage, landing outline
function updateTrialsFx(dt, wdt) {
  susp.v += (-susp.y * 260 - susp.v * 17) * Math.min(wdt, 1 / 60); susp.y = Math.max(-0.17, Math.min(0.05, susp.y + susp.v * Math.min(wdt, 1 / 60)));
  bodyMesh.position.y = susp.y;
  if (!thrown.live) riderMesh.position.y = susp.y * 0.7;
  const surf = surfaceAt(bike.x), ctl = raceState === 'racing' ? input : NO_LEAN;
  rig.update(wdt, { air: !bike.grounded, pitch: bike.pitch, tilt: Math.max(-1, Math.min(1, bike.tilt / TUNE.TILT)), slope: slopeAt(bike.x), lean: (ctl.right ? 1 : 0) - (ctl.left ? 1 : 0), brake: ctl.brake && bike.v > 1 ? 1 : 0, lift: bike.lift, speed: Math.min(1, bike.v / 28), rough: surf.bump > 0.02 ? 1 : 0 });
  debris.update(wdt);
  for (const w of loose) {
    if (!w.live) continue;
    w.v[1] -= G * wdt; for (let k = 0; k < 3; k++) w.p[k] += w.v[k] * wdt;
    const gy = L.groundAt(w.p[0], w.p[2]) + 0.31;
    if (w.p[1] < gy) { w.p[1] = gy; w.v[1] = Math.abs(w.v[1]) * 0.5; w.v[0] *= 0.93; }
    w.m.position.set(w.p[0], w.p[1], w.p[2]); w.m.rotation.set(w.p[2] * 0.12, 0, w.m.rotation.z - (w.v[0] / 0.31) * wdt);
  }
  if (thrown.live) {
    thrown.v[1] -= G * wdt; for (let k = 0; k < 3; k++) thrown.p[k] += thrown.v[k] * wdt;
    thrown.a += thrown.w * wdt;
    const gy = L.groundAt(thrown.p[0], thrown.p[2]) + 0.42;
    thrownNode.position.set(...thrown.p); thrownNode.rotation.z = thrown.a;
    if (thrown.p[1] < gy) {            // the rider breaks like everything else in this world
      const at = poseMatrix(thrown.p[0], thrown.p[1], thrown.a);
      debris.burst('black', riderPoints.map((p) => at([p[0] + 0.15, p[1] - 1.05, p[2]])), thrown.v, 2.2, 0.15);
      thrown.live = false; riderMesh.setEnabled(false); sfx.body(); shake = Math.max(shake, 0.18);
    }
  }
  const show = raceState === 'racing' && !bike.grounded && !bike.dead && bike.landing && bike.airTotal > 0.42;
  ghost.a += ((show ? 1 : 0) - ghost.a) * (1 - Math.exp(-dt * (show ? 14 : 30)));
  ghost.root.setEnabled(ghost.a > 0.03);
  let ask = 0;
  if (show) {
    const mis = wrap(bike.pitch - bike.landing.angle), ok = Math.abs(mis) <= TUNE.CLEAN && !bike.landing.bad;
    ghost.root.position.set(bike.landing.x, bike.landing.y + 0.02, 0); ghost.root.rotation.z = bike.landing.angle;
    ghost.mat.emissiveColor.copyFrom(ok ? BLACK : HAZARD);
    if (!ok && !bike.landing.bad) ask = mis > 0 ? -1 : 1;
  }
  ghost.mat.alpha = 0.26 * ghost.a;
  // spell the key out only until the idea has landed a few times
  tiltPrompt.style.opacity = ask && cleans < 3 && slow < 0.8 ? '1' : '0';
  if (ask) tiltPrompt.textContent = ask < 0 ? (MOBILE ? 'BRAKE  ▼ NOSE' : 'S  ▼ NOSE') : (MOBILE ? 'GAS  ▲ NOSE' : 'W  ▲ NOSE');
  hush.style.opacity = String((1 - slow) * 0.9);
  shake *= Math.exp(-dt * 7); punch *= Math.exp(-dt * 4);
}
const HAZARD = Color3.FromHexString('#ff2e2e'), NO_LEAN = { right: false, left: false, brake: false };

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
    const rot = (input.left ? 1 : 0) - (input.right ? 1 : 0);
    bike.pitch += rot * 2.6 * dt;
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
function syncModel(x, y, pitch, bump, wheel, lift = 0) {
  // a wheelie pivots on the rear tyre, not on the middle of the bike
  const a = pitch + lift, k = 0.69;
  model.position.set(x + k * (Math.cos(a) - Math.cos(pitch)), y + 0.02 + bump + k * (Math.sin(a) - Math.sin(pitch)), 0);
  model.rotationQuaternion = Quaternion.RotationYawPitchRoll(0, 0, a);
  if (wheelF) wheelF.rotation.z = wheel;
  if (wheelR) wheelR.rotation.z = wheel;
}

// ---------- input ----------
const input = { throttle: false, brake: false, left: false, right: false };
let jumpRequested = false;
const KEYMAP = { w: 'throttle', arrowup: 'throttle', s: 'brake', arrowdown: 'brake', a: 'left', arrowleft: 'left', d: 'right', arrowright: 'right' };
window.addEventListener('keydown', (e) => {
  const k = KEYMAP[e.key.toLowerCase()];
  if (!e.repeat && (k === 'throttle' || e.key === ' ')) wantRespawn = true;   // only counts while wrecked
  if (k) { input[k] = true; e.preventDefault(); }   // take-off (stage → racing) is handled in frame() so a held W launches at GO too
  if (e.key === ' ') { if (!e.repeat) jumpRequested = true; e.preventDefault(); }   // Space = hop the bike
  if (e.key.toLowerCase() === 'r') resetMission();
  if (e.key.toLowerCase() === 'l' && ended) goToLegSelect();
});
window.addEventListener('keyup', (e) => { const k = KEYMAP[e.key.toLowerCase()]; if (k) input[k] = false; });

// ---------- HUD ----------
const hud = {
  time: document.getElementById('time'), speed: document.getElementById('speed'),
  state: document.getElementById('state'), dist: document.getElementById('dist'), msg: document.getElementById('msg'),
};
const hintEl = document.getElementById('hint');
if (TRIALS && hintEl) hintEl.textContent = 'W gas · S brake · A/D lean · Space hop · in the air: W nose up · S nose down'; if (TRIALS && hintEl) hintEl.style.whiteSpace = 'nowrap';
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
// which way to tilt, shown during a jump until the player has got the hang of it
const tiltPrompt = document.createElement('div');
tiltPrompt.style.cssText = 'position:fixed;left:50%;top:22%;transform:translateX(-50%);font-family:monospace;font-size:24px;font-weight:700;letter-spacing:0.12em;color:#ff2e2e;z-index:6;pointer-events:none;opacity:0;transition:opacity 0.1s;white-space:pre;';
document.body.appendChild(tiltPrompt);
// slow motion bleaches the edges of the frame so the eye stays on the bike
const hush = document.createElement('div');
hush.style.cssText = 'position:fixed;inset:0;z-index:3;pointer-events:none;opacity:0;background:radial-gradient(ellipse at 45% 58%,rgba(255,255,255,0) 32%,rgba(255,255,255,0.92) 100%);';
document.body.appendChild(hush);
const gapZones = L.waterZones.filter((w) => w.type === 'gap');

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
function resetMission() {
  bike.reset();
  if (TRIALS) { trials.reset(); restoreModel(); debris.clear(); crashes = cleans = jumps = 0; slow = 1; wasSlow = false; }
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
  engineLoopSound.stop(); engineLoopSound.play();
  bgmSound.stop(); bgmSound.play();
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
    if (bike.x >= finishX) {
      ended = true; finished = true; finalTime = elapsed; raceState = 'finish'; finishT = 0;
      const prev = parseFloat(localStorage.getItem(BEST_KEY) || 'Infinity');
      const isBest = finalTime < prev; if (isBest) localStorage.setItem(BEST_KEY, finalTime.toFixed(2));
      const medal = medalFor(finalTime);
      setResultMsg(`${medal}   ${fmt(finalTime)}\nbest ${fmt(Math.min(finalTime, prev))}${isBest ? '  ★ new' : ''}${TRIALS ? `\nclean landings ${cleans}/${jumps}   crashes ${crashes}` : ''}`, 'RIDE AGAIN');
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
  // chase. During staging the anchor is pinned at the start line until the bike reaches it,
  // so the bike creeps IN from the left edge and the handoff to the moving chase is seamless
  // (anchor === renderX the instant it crosses, so nothing jumps when W is pressed).
  const anchorX = raceState === 'stage' ? Math.max(startX, renderX) : renderX;
  const s01 = Math.min(1, bike.v / 32);
  const { dist: d0, height, look, fov: fov0 } = chasePose(s01);
  // slow motion leans in; a clean landing kicks the lens wide for a moment
  const hushK = TRIALS && !bike.dead ? (1 - slow) / (1 - AIR_SLOW) : 0, landX = hushK && bike.landing ? Math.min(7, Math.max(0, bike.landing.x - renderX)) : 0;
  const dist = d0 - hushK * 1.5 - (bike.dead ? 1.6 : 0), lookAhead = look + (landX * 0.35) * hushK, fov = fov0 - hushK * 2 + punch * 6;
  const focusTarget = Math.max(renderY, profile(anchorX));
  camFocusY += (focusTarget - camFocusY) * Math.min(1, dt * 6);
  camPos.copyFrom(Vector3.Lerp(camPos, new Vector3(anchorX - 0.5, camFocusY + height, dist), 1 - Math.exp(-dt * 6)));
  camera.position.copyFrom(camPos);
  camera.setTarget(new Vector3(anchorX + lookAhead, camFocusY + AIM_Y, 0));
  const airRoll = bike.grounded ? 0 : Math.max(-0.13, Math.min(0.13, -bike.vy * 0.008));
  camRoll += ((-bike.pitch * 0.16 + airRoll) - camRoll) * (1 - Math.exp(-dt * 3.5));
  camera.rotation.z = camRoll;
  if (shake > 0.004 && !CALM) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; }
  camera.fov = fov * Math.PI / 180;
}

scene.onBeforeRenderObservable.add(() => {
  // move the shadow window in whole steps so shadow edges don't crawl as it travels
  const sx = Math.round((renderX + 6) / 2) * 2, sy = Math.round(L.groundLine(renderX) / 2) * 2;
  sun.position.set(sx - SUN_DIR.x * 80, sy - SUN_DIR.y * 80, -8 - SUN_DIR.z * 80);
  sky.position.set(camera.position.x, camera.position.y + 10, camera.position.z - 640);
  const a = L.atmosphereAt(renderX);
  scene.fogStart = a.fogStart; scene.fogEnd = a.fogEnd; scene.fogColor.copyFromFloats(...a.haze);
});

// ---------- loop ----------
const NO_INPUT = { throttle: false, brake: true, left: false, right: false };
const FULL = { throttle: true, brake: false, left: false, right: false };     // finish outro: auto-ride off
const PHYS_DT = 1 / 120;
let acc = 0, prev = null;       // prev: the physics state before the latest step, for smooth drawing between steps
let renderX = startX - APPROACH_D, renderY = 0;    // interpolated render position (mesh + camera track this)
const shot = () => ({ x: bike.x, y: bike.y, p: bike.pitch, b: bike.bump, w: bike.wheelAngle, l: bike.lift || 0 });
function frame(dt) {
  updateSlow(dt);
  const wdt = TRIALS ? dt * slow : dt;              // world time: slow motion slows the clock too
  if (TRIALS && bike.dead) {
    deadT += dt;
    if (raceState === 'racing' && (deadT > 1.35 || (wantRespawn && deadT > 0.4))) trialsRespawn();
  }
  if (!bike.dead) wantRespawn = false;
  updateMission(wdt);                                // advance countdown / race state / HUD first
  if (raceState === 'stage' && input.throttle) raceState = 'racing';   // hit or hold W → take off (works through GO)
  if (raceState === 'finish') finishT += dt;
  const racing = raceState === 'racing';            // player has control
  const riding = racing || raceState === 'finish';  // bike moving under power (fx active)
  if (raceState === 'rollin' || raceState === 'stage') {
    if (raceState === 'rollin') rollinBike(dt);     // decelerating cinematic roll-in from the far horizon
    else creepBike(dt);                             // post-GO constant creep until the player throttles
    renderX = bike.x; renderY = bike.y;
    syncModel(bike.x, bike.y, bike.pitch, 0, bike.wheelAngle);
  } else {
    if (!racing) jumpRequested = false;             // no hopping after the end
    const drive = raceState === 'finish' ? FULL : racing ? input : NO_INPUT;
    acc += wdt;
    // fixed-timestep physics drawn between its last two states, so motion stays smooth at any
    // refresh rate, including slow motion where many frames contain no physics step at all
    while (acc >= PHYS_DT) {
      prev = shot();
      if (TRIALS) { trials.step(PHYS_DT, drive, jumpRequested, !racing); jumpRequested = false; bike.wheelAngle -= ((bike.grounded ? bike.v : bike.vx) / WHEEL_RADIUS + bike.spin * 30) * PHYS_DT; }
      else stepBike(PHYS_DT, drive);
      acc -= PHYS_DT;
    }
    const cur = shot(), q = prev && Math.abs(cur.x - prev.x) < 3 ? acc / PHYS_DT : 1, o = prev || cur;   // no blending across a respawn
    const mix = (k) => o[k] + (cur[k] - o[k]) * q;
    const rX = mix('x'), rY = mix('y');
    renderX = rX; renderY = rY;
    syncModel(rX, rY, mix('p'), mix('b'), mix('w'), mix('l'));
  }
  L.update(wdt, renderX);
  if (TRIALS) {
    updateTrialsFx(dt, wdt);
    dust.updateSpeed = splash.updateSpeed = 0.02 * slow;
    sfx.ride({ v: bike.v || bike.vx, air: !bike.grounded, surface: L.surfNameAt(bike.x), spin: bike.dead ? 0 : bike.spin, slow, on: raceState !== 'timeup' && !resultShown && !bike.dead });
  }
  updateAudio(bike.v, bike.grounded, raceState !== 'timeup' && !resultShown);
  const surf = surfaceAt(bike.x);
  const loose = surf.bump > 0.02 || surf.drag > 1 || surf.grip < 0.75 ? 1 : 0.25;
  dust.emitter.copyFromFloats(bike.x - 0.45, bike.y + 0.12, 0);
  dust.emitRate = (riding && bike.grounded && bike.v > 4 && !bike.inFord) ? Math.min(220, bike.v * 9 * loose) + (bike.spin || 0) * 160 : 0;
  const wzs = waterAt(bike.x);
  if (riding && wzs && wzs.type === 'ford' && bike.grounded && bike.v > 2) {
    splash.emitter.copyFromFloats(bike.x + 0.35, wzs.waterY + 0.1, 0);
    splash.emitRate = Math.min(340, bike.v * 22);
  } else {
    splash.emitRate = 0;
  }
  speedLines.style.opacity = riding && !bike.dead ? String(Math.max(0, Math.min(0.26, (bike.v - 11) / 20)) * slow) : '0';
  let nearGap = false;
  for (const gp of gapZones) if (bike.x > gp.x0 - 9 && bike.x < gp.x0 + 1 && bike.grounded) nearGap = true;
  jumpPrompt.style.opacity = (racing && nearGap && !TRIALS) ? '1' : '0';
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
  updateCamera(dt);
  scene.render();
}
// gate the opening state behind the Start screen instead of auto-arming on load: reveal the
// buttons now that everything above is ready, and defer resetMission() to a click (or the
// Full Run shortcut's auto-start below)
const startScreen = document.getElementById('startScreen');
const startLoadingEl = document.getElementById('startLoading');
const startBtn = document.getElementById('startBtn');
const fullRunBtn = document.getElementById('fullRunBtn');
const modeDividerEl = document.getElementById('modeDivider');
if (startLoadingEl) startLoadingEl.style.display = 'none';
if (startBtn) startBtn.style.display = 'inline-block';
if (modeDividerEl) modeDividerEl.style.display = 'flex';
if (fullRunBtn) fullRunBtn.style.display = 'inline-block';
function beginRace() {
  if (startScreen) startScreen.style.display = 'none';
  resetMission();       // now that camPos / renderX / acc are declared, arm the opening state (also starts engineLoop + bgm)
  // the physics/render loop reads mission state (checkpoints, elapsed, etc.) that only
  // exists after resetMission() runs, so it doesn't start until here
  engine.runRenderLoop(() => frame(Math.min(engine.getDeltaTime() / 1000, 0.05)));
}
startBtn?.addEventListener('click', beginRace, { once: true });
// Full Run is a direct-start shortcut from ANY leg's start screen: if this page is already
// the Full Run (arrived via the shortcut below, or a direct ?leg=full link), clicking it
// starts immediately, same as START; otherwise it reloads onto ?leg=full&auto=1, and the
// auto=1 flag below fires beginRace() the instant that reloaded page is ready — no second click
fullRunBtn?.addEventListener('click', () => {
  if (CURRENT_LEG_ID === 'full') { beginRace(); return; }
  const params = new URLSearchParams(location.search);
  params.set('leg', 'full');
  params.set('auto', '1');
  location.href = `?${params.toString()}`;
}, { once: true });
if (CURRENT_LEG_ID === 'full' && new URLSearchParams(location.search).get('auto') === '1') beginRace();
window.addEventListener('resize', () => engine.resize());

// ---------- speed lines ----------
const speedLines = document.createElement('div');
speedLines.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;transition:opacity 0.15s linear;';
const slStyle = document.createElement('style');
slStyle.textContent = '@keyframes nxstreak{from{transform:translateX(72vw)}to{transform:translateX(-104vw)}}';
document.head.appendChild(slStyle);
for (let i = 0; i < 8; i++) {
  const ln = document.createElement('div');
  const top = i % 2 === 0 ? (5 + Math.random() * 22) : (74 + Math.random() * 20);
  ln.style.cssText = `position:absolute;top:${top}%;left:0;width:${14 + Math.random() * 16}%;height:${1 + Math.round(Math.random())}px;background:linear-gradient(90deg,rgba(120,128,140,0.7),rgba(120,128,140,0));animation:nxstreak ${0.4 + Math.random() * 0.4}s linear infinite;animation-delay:${-Math.random()}s;`;
  speedLines.appendChild(ln);
}
document.body.appendChild(speedLines);

window.__nx = {
  scene, camera, engine, bike, input, L,
  advance: (sec) => { const n = Math.round(sec / PHYS_DT); for (let i = 0; i < n; i++) frame(PHYS_DT); },
  trials, slow: () => slow, stats: () => ({ crashes, cleans, jumps }),
  state: () => ({ raceState, elapsed, timeLeft, bonusEarned, finished, ended, x: bike.x }),
};

// ---------- touch controls (mobile) — drive the SAME input object / flags as the keyboard ----------
// Placed at the end so every referenced binding (hud, input, jumpRequested, resetMission, ended) exists.
// Minimal layout: JUMP (left) · THROTTLE/GAS (right) · ⟳ restart (bottom-center).
// Pointer events → multi-touch (gas + jump) works; mouse still fine on hybrid devices.
if (MOBILE) {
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
    #touch #tBrake    { left:calc(env(safe-area-inset-left,0px) + 27vmin); bottom:9vmin; }
    #touch #tRestart  { bottom:calc(env(safe-area-inset-bottom,0px) + 3vmin); left:calc(50% - 4.5vmin);
      width:9vmin; height:9vmin; font-size:5vmin; }
    /* the ⟳ glyph carries its own top-heavy metrics — nudge it to sit dead-centre in the circle */
    #touch #tRestart span { display:block; line-height:1; transform:translateY(-2%); }`;
  document.head.appendChild(style);

  const pad = document.createElement('div');
  pad.id = 'touch';
  pad.innerHTML =
    `<div class="btn lg go" id="tThrottle">GAS</div>
     <div class="btn lg" id="tJump">JUMP</div>${TRIALS ? '<div class="btn lg" id="tBrake">BRAKE</div>' : ''}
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
  if (TRIALS) hold('#tBrake', () => { input.brake = true; }, () => { input.brake = false; });
  hold('#tThrottle', () => { input.throttle = true; wantRespawn = true; }, () => { input.throttle = false; });
  hold('#tJump', () => { jumpRequested = true; wantRespawn = true; }, () => {});
  pad.querySelector('#tRestart').addEventListener('pointerdown', (e) => { e.preventDefault(); resetMission(); });
  // tapping the results card also restarts on touch; hide the keyboard hint too
  hud.msg.style.pointerEvents = 'auto';
  hud.msg.addEventListener('pointerdown', (e) => { if (ended) { e.preventDefault(); resetMission(); } });
  if (hintEl) hintEl.style.display = 'none';
}
