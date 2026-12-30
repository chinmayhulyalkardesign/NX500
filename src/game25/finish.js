// The finish: everything done to the picture after the scene is drawn. The scene itself is drawn once. Solid things
// leave their nearness in the picture's unused alpha channel, and all four effects are worked out from that.
//
// Contact shade (ambient occlusion): corners and the foot of things get less of the sky's light. Half size, computers only;
//   the bike has its own baked into the model, so phones have that part too.
// Glow (bloom): only things that give light. In a white world a plain brightness test would fog the whole picture.
// Sun rays: light spills from the sun past whatever stands in front of it. Air has to be deep to be lit, so the road and
//   the bike, which are close, stay clear.
// Per-object motion blur: everything smears by how far it really crosses the screen while a shutter is open:
// roadside grass a lot, the road some, hills almost nothing. The bike and rider hold still in the frame, so
// they stay sharp. So does whatever can end the ride, because a hazard must never be harder to see.
import { RegisterMaterialPlugin, MaterialPluginBase, PostProcess, Effect, Texture, Constants, Vector3, Matrix } from '@babylonjs/core';

const SHUTTER = 0.55 / 60;         // seconds the shutter stays open; fixed, so a slow computer doesn't blur more
const CAP = 0.026;                 // longest smear, as a share of the picture
// bike, rider, wreckage, and everything on the road that has to be jumped. Speed breakers are left out on purpose:
// they pass for plain road, and staying sharp would give them away.
const SHARP = /^(body|chassis|axle[FR]|wheel[FR]|spin[FR]|looseWheel|rider|lens|shard-|hazard|takeoff|rock$|chip$)/;

// how nearness (1 / metres) is written into alpha. Fine: 16-bit, exact to a few millimetres on the road. Plain: 8-bit, for phones.
const FINE = { write: '4.0 * gl_FragCoord.w', sky: '0.001', read: 'abs(a) * 0.25', solid: '0.0015', from: '0.0', to: '0.006', skyLo: '0.0005', skyHi: '0.0025, 0.0045' };
const PLAIN = { write: '0.15 + 0.85 * sqrt(min(1.0, 3.0 * gl_FragCoord.w))', sky: '0.155', read: 'pow(max(0.0, abs(a) - 0.15) / 0.85, 2.0) / 3.0', solid: '0.04', from: '0.02', to: '0.15', skyLo: '0.12', skyHi: '0.165, 0.185' };
let NEARLY = PLAIN;

class NearnessPlugin extends MaterialPluginBase {
  constructor(material) { super(material, 'Nearness', 500, { NEARNESS: false, KEEPSHARP: false, OPENSKY: false }); this._enable(true); }
  prepareDefinesBeforeAttributes(defines, scene, mesh) { defines.NEARNESS = !this._material.needAlphaBlendingForMesh(mesh); defines.KEEPSHARP = SHARP.test(mesh.name); defines.OPENSKY = mesh.name === 'sky'; }
  getClassName() { return 'NearnessPlugin'; }
  getCustomCode(type) {
    return type !== 'fragment' ? null : { CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
#ifdef NEARNESS
color.a = ${NEARLY.write};
#ifdef KEEPSHARP
color.a = -color.a;            // below zero: keep sharp (an 8-bit picture stores this as plain 0)
#endif
#ifdef OPENSKY
color.a = ${NEARLY.sky};
#endif
#endif` };
  }
}
// call before any material is made
export function markNearness(engine, mobile) {
  if (!mobile && engine.version > 1 && engine.getCaps().textureHalfFloatRender) NEARLY = FINE;
  RegisterMaterialPlugin('Nearness', (m) => { if (m.getClassName() === 'StandardMaterial') new NearnessPlugin(m); });
}

const near = () => `float nearness(float a) { return ${NEARLY.read}; }`;

// how closed-in each point is: ten looks around it, against the surface it lies on
const SHADE = () => `precision highp float;
varying vec2 vUV; uniform sampler2D textureSampler; uniform vec2 px; uniform vec2 lens;
${near()}
vec3 at(vec2 uv) { float n = nearness(texture2D(textureSampler, uv).a); float z = 1.0 / max(n, 0.002); return vec3((uv * 2.0 - 1.0) * lens * z, z); }
void main(void) {
  vec3 p = at(vUV); if (p.z > 75.0) { gl_FragColor = vec4(1.0); return; }
  vec3 r = at(vUV + vec2(px.x, 0.0)) - p, l = p - at(vUV - vec2(px.x, 0.0)), u = at(vUV + vec2(0.0, px.y)) - p, d = p - at(vUV - vec2(0.0, px.y));      // px: three pixels
  vec3 n = normalize(cross(abs(u.z) < abs(d.z) ? u : d, abs(r.z) < abs(l.z) ? r : l)); if (dot(n, p) > 0.0) n = -n;
  vec2 cell = mod(floor(gl_FragCoord.xy), 4.0); float turn = (cell.x * 4.0 + mod(cell.x * 2.0 + cell.y * 5.0, 4.0) * 1.0 + cell.y) * 0.3927;
  float R = 1.1 + p.z * 0.016; vec2 reach = min(vec2(0.09), R / (lens * p.z) * 0.5); float sum = 0.0;
  for (int i = 0; i < 10; i++) {
    float f = (float(i) + 0.6) / 10.0, a = turn + float(i) * 2.399; vec3 v = at(vUV + vec2(cos(a), sin(a)) * reach * f) - p;
    float vv = dot(v, v); sum += max(0.0, dot(v, n) - 0.02 - 0.002 * p.z) / (vv + 0.04) * smoothstep(R * R * 1.6, R * R * 0.3, vv);
  }
  float ao = max(0.0, 1.0 - sum * 0.225 * R); ao = mix(ao, 1.0, max(smoothstep(40.0, 75.0, p.z), 1.0 - smoothstep(5.0, 9.5, p.z)));      // grass right by the camera only makes blotches
  gl_FragColor = vec4(ao, min(1.0, p.z / 75.0), 0.0, 1.0);
}`;
// average over the same 4 x 4 pattern, but never across an edge
const SMOOTH = `precision highp float;
varying vec2 vUV; uniform sampler2D textureSampler; uniform vec2 px;
void main(void) {
  vec2 me = texture2D(textureSampler, vUV).rg; float s = 0.0, w = 0.0001;
  for (int x = 0; x < 4; x++) for (int y = 0; y < 4; y++) { vec2 c = texture2D(textureSampler, vUV + (vec2(float(x), float(y)) - 1.5) * px).rg; float k = max(0.0, 1.0 - abs(c.g - me.g) * 40.0 / (0.15 + me.g)); s += c.r * k; w += k; }
  gl_FragColor = vec4(w > 0.01 ? s / w : me.r);
}`;
// rgb: what gives light. a: open sky that the sun can shine through
const LIGHTS = () => `precision highp float;
varying vec2 vUV; uniform sampler2D textureSampler; uniform sampler2D sceneSampler; uniform vec2 px; uniform float day;
void main(void) {
  vec4 sum = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    vec4 c = texture2D(sceneSampler, vUV + (vec2(i < 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0)) * px);
    float lum = max(c.r, max(c.g, c.b)), sky = step(${NEARLY.skyLo}, c.a) * (1.0 - smoothstep(${NEARLY.skyHi}, c.a)), th = 0.52 + 0.75 * day;
    float lit = mix(smoothstep(th, th + 0.3, lum), smoothstep(0.965, 1.0, lum) * day, sky);
    sum += vec4(c.rgb * lit, sky);
  }
  gl_FragColor = sum * 0.25;
}`;
const WIDE = `precision highp float;
varying vec2 vUV; uniform sampler2D textureSampler; uniform vec2 dir;
void main(void) {
  vec4 s = texture2D(textureSampler, vUV) * 0.16; float w = 0.16;
  for (int i = 1; i <= 7; i++) { float k = 0.16 * exp(-float(i * i) / 18.0); s += (texture2D(textureSampler, vUV + dir * (float(i) * 1.5)) + texture2D(textureSampler, vUV - dir * (float(i) * 1.5))) * k; w += 2.0 * k; }
  gl_FragColor = s / w;
}`;
const RAYS = (taps) => `precision highp float;
varying vec2 vUV; uniform sampler2D textureSampler; uniform sampler2D lightSampler; uniform vec2 sun; uniform float aspect; uniform float drift;
void main(void) {
  vec2 to = sun - vUV, wide = vec2(aspect, 1.0); float s = 0.0, w = 0.0;
  for (int i = 0; i < ${taps}; i++) {
    float f = (float(i) + 0.5) / float(${taps}); f = 1.0 - (1.0 - f) * (1.0 - f) * 1.0; vec2 q = vUV + to * f, d = (q - sun) * wide; float k = exp(-dot(d, d) * 26.0);
    s += k * texture2D(lightSampler, clamp(q, 0.0, 1.0)).a * step(abs(q.x - 0.5), 0.56) * step(abs(q.y - 0.5), 0.56); w += k;
  }
  // light through broken haze is uneven round the sun
  float a = atan(to.y, to.x * aspect), far = length(to * wide), beam = 0.5 + 0.5 * (0.45 * sin(a * 13.0 + drift) + 0.33 * sin(a * 23.0 - drift * 1.7 + 1.0) + 0.22 * sin(a * 41.0 + drift * 0.6 + 2.0));
  beam = mix(0.75, smoothstep(0.22, 0.85, beam), smoothstep(0.06, 0.3, far));
  gl_FragColor = vec4(texture2D(textureSampler, vUV).rgb, s / max(w, 0.0001) * beam * exp(-far * 1.7));
}`;

const LAST = (taps, glow, shade) => `precision highp float;
varying vec2 vUV; uniform sampler2D textureSampler; uniform vec3 flow;
${glow ? 'uniform sampler2D sceneSampler; uniform float rays; uniform float day;' : '#define sceneSampler textureSampler'}
${shade ? 'uniform sampler2D shadeSampler;' : ''}
${near()}
void main(void) {
  vec4 here = texture2D(sceneSampler, vUV); vec3 sum = here.rgb; float mine = nearness(here.a); vec2 trail = vec2(0.0);
  vec2 per = 0.5 * (flow.xy + (vUV * 2.0 - 1.0) * flow.z);             // smear of something one metre away
  float pace = length(per);
  if (here.a > ${NEARLY.solid} && pace > 1e-5) {
    float top = mine; vec2 far = per / pace * ${CAP.toFixed(4)};
    top = max(top, NEARBY(far * 0.5)); top = max(top, NEARBY(-far * 0.5)); top = max(top, NEARBY(far * 0.22)); top = max(top, NEARBY(-far * 0.22));
    top = min(top, ${CAP.toFixed(4)} / pace); trail = per * min(mine, top);
    if (top * pace > 0.0004) {
      float w = 1.0;
      for (int i = 0; i < ${taps}; i++) {
        float t = (float(i) + 0.5) / float(${taps}) - 0.5; vec2 at = vUV + per * top * t; if (at.x < 0.0 || at.x > 1.0 || at.y < 0.0 || at.y > 1.0) continue;
        vec4 c = texture2D(sceneSampler, at); float its = nearness(c.a), reach = abs(t) * 2.0 * top;
        // a neighbour counts if it sweeps over this point, or if this point sweeps over it; sharp things never bleed
        float k = smoothstep(${NEARLY.from}, ${NEARLY.to}, c.a) * smoothstep(reach * 0.8, reach * 1.05 + 1e-6, max(its, mine));
        sum += c.rgb * k; w += k;
      }
      sum /= w;
    }
  }
  ${shade ? `float ao = (texture2D(shadeSampler, vUV).r * 2.0 + texture2D(shadeSampler, vUV + trail * 0.33).r + texture2D(shadeSampler, vUV - trail * 0.33).r) * 0.25;
  sum *= mix(vec3(0.24, 0.25, 0.29), vec3(1.0), ao);` : ''}
  ${glow ? `vec4 g = texture2D(textureSampler, vUV);
  float open = step(${NEARLY.skyLo}, here.a) * (1.0 - smoothstep(${NEARLY.skyHi}, here.a)), deep = here.a <= ${NEARLY.skyLo} ? 0.1 : mix(1.0 - exp(-1.0 / (max(mine, 0.0005) * 60.0)), 0.3, open);      // how much air there is to light up
  sum = mix(sum, vec3(1.0, 0.995, 0.98), min(0.8, g.a * rays * deep));
  sum = 1.0 - (1.0 - min(sum, 1.0)) * (1.0 - min(g.rgb * mix(0.85, 0.5, day), 1.0));` : ''}
  gl_FragColor = vec4(sum, 1.0);
}`.replace(/NEARBY\((.*?)\)(?=\))/g, 'nearness(max(0.0, texture2D(sceneSampler, vUV + $1).a))');

export function createFinish(scene, camera, mobile) {
  const engine = scene.getEngine(), none = { update() {}, less() { return false; }, look: {} };
  if (engine.version < 2) return none;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = NEARLY === FINE;                                               // contact shade needs the finer record of distance
  const look = { day: 1, rays: 0.5, sun: null };                              // sun: its place in the world
  const S = Effect.ShadersStore, taps = mobile ? 7 : 13;
  S.nxShadeFragmentShader = SHADE(); S.nxSmoothFragmentShader = SMOOTH; S.nxLightsFragmentShader = LIGHTS(); S.nxWideFragmentShader = WIDE; S.nxRaysFragmentShader = RAYS(mobile ? 14 : 28);
  S.nxLastFragmentShader = LAST(taps, false, false); S.nxLastGlowFragmentShader = LAST(taps, true, false); S.nxLastFullFragmentShader = LAST(taps, true, true);
  // see-through things (haze, smoke, snow) colour the picture but must leave the nearness of what is behind them alone
  const blend = engine._alphaState, set = blend.setAlphaBlendFunctionParameters.bind(blend);
  blend.setAlphaBlendFunctionParameters = (a, b, c, d, i) => set(a, b, 0, 1, i);

  let flow = [0, 0, 0], sunAt = [0.5, 0.9], sunOn = 0, passes = [], drift = 0, level = fine ? 3 : 2;
  const lastly = (e) => e.setFloat3('flow', flow[0], flow[1], flow[2]);
  // a pass's size is the size of the picture handed to it, so the first is always full size: it receives the scene
  const pass = (name, shader, uniforms, samplers, size, apply) => {
    const first = !passes.length, p = new PostProcess(name, shader, uniforms, samplers, size, camera, Texture.BILINEAR_SAMPLINGMODE, engine, false, null, first && fine ? Constants.TEXTURETYPE_HALF_FLOAT : Constants.TEXTURETYPE_UNSIGNED_BYTE);
    if (first) p.samples = 4; p.alphaMode = Constants.ALPHA_DISABLE; p.onApply = apply; passes.push(p); return p;
  };
  const lensOf = () => { const P = camera.getProjectionMatrix().m; return [1 / P[0], 1 / P[5]]; };
  const texel = (e, p, k = 1) => e.setFloat2('px', k / p.width, k / p.height);
  function build() {
    for (const p of passes) { camera.detachPostProcess(p); p.dispose(camera); } passes = [];
    if (level === 0) return;
    if (level === 1) { pass('last', 'nxLast', ['flow'], null, 1, lastly); return; }
    let sceneIn, shadeIn = null;
    if (level === 3) {
      sceneIn = pass('shade', 'nxShade', ['px', 'lens'], null, 1, (e) => { texel(e, sceneIn, 3); const l = lensOf(); e.setFloat2('lens', l[0], l[1]); });
      const sm = pass('smooth', 'nxSmooth', ['px'], null, 0.5, (e) => texel(e, sm));
    }
    const lights = pass('lights', 'nxLights', ['px', 'day'], ['sceneSampler'], level === 3 ? 0.5 : 1, (e) => { e.setTextureFromPostProcess('sceneSampler', sceneIn); texel(e, sceneIn, 1); e.setFloat('day', look.day); });
    if (level === 3) shadeIn = lights; else sceneIn = lights;
    const a = pass('wideX', 'nxWide', ['dir'], null, 0.25, (e) => e.setFloat2('dir', 1 / a.width, 0));
    const b = pass('wideY', 'nxWide', ['dir'], null, 0.25, (e) => e.setFloat2('dir', 0, 1 / b.height));
    pass('rays', 'nxRays', ['sun', 'aspect', 'drift'], ['lightSampler'], 0.25, (e) => { e.setTextureFromPostProcess('lightSampler', a); e.setFloat2('sun', sunAt[0], sunAt[1]); e.setFloat('aspect', sceneIn.width / sceneIn.height); e.setFloat('drift', drift); });
    pass('last', level === 3 ? 'nxLastFull' : 'nxLastGlow', ['flow', 'rays', 'day'], level === 3 ? ['sceneSampler', 'shadeSampler'] : ['sceneSampler'], 0.25, (e) => {
      lastly(e); e.setTextureFromPostProcess('sceneSampler', sceneIn); if (shadeIn) e.setTextureFromPostProcess('shadeSampler', shadeIn); e.setFloat('rays', look.rays * sunOn * look.day); e.setFloat('day', look.day);
    });
  }
  build();

  const last = camera.position.clone(), v = new Vector3(), t = new Vector3(), q = new Vector3(), M = new Matrix();
  return {
    look, get level() { return level; },
    // one step simpler, for a computer that struggles: first contact shade goes, then glow and rays, then the blur
    less() { if (!level) return false; level--; build(); return true; },
    // after the camera has moved, before drawing
    update(dt) {
      if (!level || dt <= 0) return;
      drift += dt * 0.09;
      if (look.sun) {
        camera.getViewMatrix(true).multiplyToRef(camera.getProjectionMatrix(), M); Vector3.TransformCoordinatesToRef(look.sun, M, q);
        sunAt = [q.x * 0.5 + 0.5, q.y * 0.5 + 0.5]; const out = Math.max(Math.abs(q.x), Math.abs(q.y)); sunOn = q.z > 1 ? 0 : 1 - Math.min(1, Math.max(0, (out - 1.05) / 0.35));
      }
      const d = camera.position.subtract(last); last.copyFrom(camera.position);
      if (still || d.length() > 2.5) return;            // a respawn or a cut is not a movement
      Vector3.LerpToRef(v, d.scale(1 / dt), 0.35, v);
      Vector3.TransformNormalToRef(v, camera.getViewMatrix(), t);
      const P = camera.getProjectionMatrix().m;
      flow = [-P[0] * t.x * SHUTTER, -P[5] * t.y * SHUTTER, t.z * SHUTTER];
    },
  };
}
