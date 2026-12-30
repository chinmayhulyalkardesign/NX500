// A turning wheel. Up to a walking pace the real spokes and discs are drawn. Faster than that they
// would turn further than one spoke gap per frame, which the eye reads as juddering or running
// backwards, so they give way to what a spinning wheel looks like: an even smear with faint streaks.
import { MeshBuilder, StandardMaterial, DynamicTexture, Color3 } from '@babylonjs/core';
import { ss } from './geo.js';

const FROM = 2.5, FULL = 8;          // m/s: where the smear starts, and where it has taken over
const STREAKS = 5.5;                 // rad/s: the streaks never turn faster than the eye can follow

// layers: [z, inner radius, outer radius, grey, how solid]
function smear(name, layers, wheel, scene) {
  return layers.map(([z, r0, r1, grey, solid], i) => {
    const N = 256, t = new DynamicTexture(name + i, { width: N, height: N }, scene, true), c = t.getContext(), img = c.createImageData(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = (x + 0.5) / N * 2 - 1, dy = (y + 0.5) / N * 2 - 1, r = Math.hypot(dx, dy) * r1, a = Math.atan2(dy, dx), px = 2 * r1 / N * 1.5;
      const edge = Math.max(0, Math.min(1, (r1 - px - r) / px)) * Math.max(0, Math.min(1, (r - r0) / px));
      const streak = 0.5 + 0.28 * Math.sin(a * 3 + 1) + 0.22 * Math.sin(a * 5 + 2.6), ring = 0.93 + 0.07 * Math.sin(r * 520);
      const g = 255 * Math.min(1, grey * (0.84 + 0.32 * streak) * ring);
      img.data.set([g, g, g * 1.03, 255 * edge * (solid > 0.9 ? solid : solid * (0.8 + 0.4 * streak))], (y * N + x) * 4);
    }
    c.putImageData(img, 0, 0); t.update(); t.hasAlpha = true;
    const m = new StandardMaterial(name + i, scene); m.diffuseTexture = t; m.useAlphaFromDiffuseTexture = true; m.specularColor = new Color3(0.12, 0.12, 0.12); m.backFaceCulling = false; m.twoSidedLighting = true;
    const d = MeshBuilder.CreatePlane(name + i, { size: r1 * 2 }, scene);
    d.material = m; d.parent = wheel.parent; d.position.copyFrom(wheel.position); d.position.z += z; d.isPickable = false; d.setEnabled(false); d.receiveShadows = true;
    return d;
  });
}

export function createSpin(wheels, scene) {
  const all = wheels.map(({ wheel, spokes, layers }, i) => ({ wheel, spokes, smears: smear('spin' + i, layers, wheel, scene) }));
  let turn = 0, shown = -1;
  const show = (q) => {
    if (q === shown) return; shown = q;
    for (const w of all) {
      const on = w.wheel.isEnabled(false);
      w.spokes.setEnabled(q < 1); w.spokes.visibility = q <= 0 ? 1 : 1 - q;
      for (const d of w.smears) { d.setEnabled(on && q > 0); d.visibility = Math.min(1, q * 1.6); }
    }
  };
  return {
    // angle: how far the wheels have really turned; v: road speed
    update(angle, v, dt) {
      for (const w of all) w.wheel.rotation.z = angle;
      turn -= Math.min(STREAKS, Math.abs(v) / 0.33) * Math.sign(v || 1) * dt;
      show(ss(Math.abs(v), FROM, FULL));
      for (const w of all) for (const d of w.smears) d.rotation.z = turn;
    },
    // after a crash or a fresh start, look again at what should be drawn
    refresh() { shown = -1; },
    hide() { shown = -1; for (const w of all) for (const d of w.smears) d.setEnabled(false); },
  };
}
