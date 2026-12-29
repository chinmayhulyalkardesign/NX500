// Per-object motion blur. Everything smears by how far it really crosses the screen while a shutter is open:
// roadside grass a lot, the road some, hills almost nothing. The bike and rider hold still in the frame, so
// they stay sharp. So does whatever can end the ride, because a hazard must never be harder to see.
//
// The scene is drawn once. Solid things leave their nearness in the picture's unused alpha channel
// (0 = keep sharp), and a single pass at the end turns that and the camera's movement into a smear.
import { RegisterMaterialPlugin, MaterialPluginBase, PostProcess, Effect, Texture, Constants, Vector3 } from '@babylonjs/core';

const SHUTTER = 0.55 / 60;         // seconds the shutter stays open; fixed, so a slow computer doesn't blur more
const CAP = 0.026;                 // longest smear, as a share of the picture
// bike, rider, wreckage, and everything on the road that has to be jumped. Speed breakers are left out on purpose:
// they pass for plain road, and staying sharp would give them away.
const SHARP = /^(body|chassis|axles|wheel[FR]|spin[FR]|looseWheel|rider|lens|shard-|hazard|takeoff|rock$|chip$)/;

class NearnessPlugin extends MaterialPluginBase {
  constructor(material) { super(material, 'Nearness', 500, { NEARNESS: false, KEEPSHARP: false }); this._enable(true); }
  prepareDefinesBeforeAttributes(defines, scene, mesh) { defines.NEARNESS = !this._material.needAlphaBlendingForMesh(mesh); defines.KEEPSHARP = SHARP.test(mesh.name); }
  getClassName() { return 'NearnessPlugin'; }
  getCustomCode(type) {
    return type !== 'fragment' ? null : { CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
#ifdef NEARNESS
#ifdef KEEPSHARP
color.a = 0.0;
#else
color.a = 0.15 + 0.85 * sqrt(min(1.0, 3.0 * gl_FragCoord.w));
#endif
#endif` };
  }
}
// call before any material is made
export const markNearness = () => RegisterMaterialPlugin('Nearness', (m) => { if (m.getClassName() === 'StandardMaterial') new NearnessPlugin(m); });

const shader = (taps) => `precision highp float;
varying vec2 vUV; uniform sampler2D textureSampler; uniform vec3 flow;
float nearness(float a) { float k = max(0.0, a - 0.15) / 0.85; return k * k / 3.0; }
void main(void) {
  vec4 here = texture2D(textureSampler, vUV); vec3 sum = here.rgb;
  vec2 per = 0.5 * (flow.xy + (vUV * 2.0 - 1.0) * flow.z);             // smear of something one metre away
  float pace = length(per);
  if (here.a > 0.04 && pace > 1e-5) {
    float mine = nearness(here.a), top = mine; vec2 far = per / pace * ${CAP.toFixed(4)};
    top = max(top, nearness(texture2D(textureSampler, vUV + far * 0.5).a)); top = max(top, nearness(texture2D(textureSampler, vUV - far * 0.5).a));
    top = max(top, nearness(texture2D(textureSampler, vUV + far * 0.22).a)); top = max(top, nearness(texture2D(textureSampler, vUV - far * 0.22).a));
    top = min(top, ${CAP.toFixed(4)} / pace);
    if (top * pace > 0.0004) {
      float w = 1.0;
      for (int i = 0; i < ${taps}; i++) {
        float t = (float(i) + 0.5) / float(${taps}) - 0.5; vec2 at = vUV + per * top * t; if (at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0) continue;
        vec4 c = texture2D(textureSampler, at); float its = nearness(c.a), reach = abs(t) * 2.0 * top;
        // a neighbour counts if it sweeps over this point, or if this point sweeps over it; sharp things never bleed
        float k = smoothstep(0.02, 0.15, c.a) * (its > mine ? smoothstep(reach * 0.8, reach * 1.05 + 1e-6, its) : smoothstep(reach * 0.8, reach * 1.05 + 1e-6, mine));
        sum += c.rgb * k; w += k;
      }
      sum /= w;
    }
  }
  gl_FragColor = vec4(sum, 1.0);
}`;

export function createMotionBlur(scene, camera, mobile) {
  const engine = scene.getEngine();
  if (engine.version < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) return { on: false, update() {}, off() {} };
  Effect.ShadersStore.nxMotionFragmentShader = shader(mobile ? 7 : 13);
  const pass = new PostProcess('motion', 'nxMotion', ['flow'], null, 1, camera, Texture.BILINEAR_SAMPLINGMODE, engine, false, null, Constants.TEXTURETYPE_UNSIGNED_BYTE);
  pass.samples = 4; pass.alphaMode = Constants.ALPHA_DISABLE;
  // see-through things (haze, smoke, snow) colour the picture but must leave the nearness of what is behind them alone
  const blend = engine._alphaState, set = blend.setAlphaBlendFunctionParameters.bind(blend);
  blend.setAlphaBlendFunctionParameters = (a, b, c, d, i) => set(a, b, 0, 1, i);
  const last = camera.position.clone(), v = new Vector3(), t = new Vector3(); let flow = [0, 0, 0];
  pass.onApply = (e) => e.setFloat3('flow', flow[0], flow[1], flow[2]);
  const me = {
    on: true,
    // after the camera has moved, before drawing
    update(dt) {
      if (!me.on || dt <= 0) return;
      const d = camera.position.subtract(last); last.copyFrom(camera.position);
      if (d.length() > 2.5) return;                     // a respawn or a cut is not a movement
      Vector3.LerpToRef(v, d.scale(1 / dt), 0.35, v);
      Vector3.TransformNormalToRef(v, camera.getViewMatrix(), t);
      const P = camera.getProjectionMatrix().m;
      flow = [-P[0] * t.x * SHUTTER, -P[5] * t.y * SHUTTER, t.z * SHUTTER];
    },
    off() { if (me.on) { me.on = false; camera.detachPostProcess(pass); } },
  };
  return me;
}
