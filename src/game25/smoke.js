// Volumetric smoke and dust. Each puff is a small ball of real volume: the shader walks through it, gathers
// density from a block of 3D noise, and asks at every step how much sunlight got that far. So a plume is bright
// on the sunny side, dark in its own shade, and thin at the edges. All puffs are one mesh and one draw call.
import { Mesh, VertexData, VertexBuffer, ShaderMaterial, Effect, RawTexture3D, Texture, Constants, Vector3, Vector4 } from '@babylonjs/core';
import { mulberry32 } from './geo.js';
import { air } from './air.js';

Effect.ShadersStore.puffVertexShader = `precision highp float;
attribute vec3 position; attribute vec4 puff; attribute vec4 info;
uniform mat4 viewProjection; uniform vec3 camR; uniform vec3 camU;
varying vec2 vC; varying vec4 vInfo; varying vec3 vW; varying float vS;
void main(){ vC=position.xy; vInfo=info; vS=puff.w; vW=puff.xyz+(camR*position.x+camU*position.y)*puff.w; gl_Position=viewProjection*vec4(vW,1.0); }`;
Effect.ShadersStore.puffFragmentShader = `precision highp float; precision highp sampler3D;
varying vec2 vC; varying vec4 vInfo; varying vec3 vW; varying float vS;
uniform sampler3D noise3; uniform vec3 sunV; uniform float time; uniform float day; uniform vec4 airTone; uniform vec4 airShape;
float dens(vec3 p){ float r=length(p); if(r>1.0) return 0.0;
  vec3 q=p*0.34+vec3(vInfo.z,vInfo.z*0.37-time*0.02,vInfo.z*0.71);
  float n=texture(noise3,q).r*0.68+texture(noise3,q*2.3+0.31).r*0.32;
  return smoothstep(0.0,0.55,(1.0-r)*1.15+(n-0.56)*1.7)*smoothstep(1.0,0.72,r); }
void main(){ float r2=dot(vC,vC); if(r2>1.0) discard; float h=sqrt(1.0-r2),ds=2.0*h/float(STEPS);
  float T=1.0,L=0.0; for(int i=0;i<STEPS;i++){ vec3 p=vec3(vC,h-(float(i)+0.5)*ds); float d=dens(p); if(d>0.004){ float a=1.0-exp(-d*ds*vInfo.x); float l=exp(-(dens(p+sunV*0.28)+dens(p+sunV*0.62))*0.95); L+=T*a*l; T*=1.0-a; } }
  float A=1.0-T; if(A<0.004) discard; float lit=L/A;
  vec3 c=vec3(vInfo.y)*mix(vec3(0.60,0.62,0.66),vec3(1.16,1.15,1.13),lit)*day;
  float back=max(0.0,-vW.z-airShape.w),low=exp(-max(0.0,vW.y-airShape.y)*airShape.z);
  c=mix(c,airTone.rgb,airTone.w*(1.0-exp(-back*airShape.x*low)));
  gl_FragColor=vec4(min(c,vec3(1.0)),A*smoothstep(0.0,0.3*vS+0.02,vW.y-vInfo.w)); }`;

// how each kind of fire behaves. A cold morning holds smoke down: it climbs, slows, and slides off sideways
const FIRE = {
  kiln: { n: 24, life: 19, rise: 9.5, s0: 0.85, s1: 5.4, dens: 2.9, shade: 0.4, drift: 2.3 },
  hearth: { n: 9, life: 10, rise: 6.2, s0: 0.24, s1: 1.7, dens: 1.35, shade: 0.8, drift: 0.55 },
};

export function createSmoke(scene, sunDir, mobile) {
  if (scene.getEngine().version < 2) return { kick() {}, burst() {}, clear() {}, update() {}, count: 0 };      // no 3D textures: ride without smoke
  const CAP = mobile ? 90 : 190, corner = new Float32Array(CAP * 12), puff = new Float32Array(CAP * 16), info = new Float32Array(CAP * 16), idx = [];
  for (let i = 0; i < CAP; i++) { corner.set([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], i * 12); idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
  const mesh = new Mesh('smoke', scene), vd = new VertexData(); vd.positions = corner; vd.indices = idx; vd.applyToMesh(mesh);
  const engine = scene.getEngine(), bufP = new VertexBuffer(engine, puff, 'puff', true, false, 4), bufI = new VertexBuffer(engine, info, 'info', true, false, 4);
  mesh.setVerticesBuffer(bufP); mesh.setVerticesBuffer(bufI); mesh.alwaysSelectAsActiveMesh = true; mesh.isPickable = false; mesh.doNotSyncBoundingInfo = true;
  // a tile of cloudy noise that repeats without a seam
  const N = 32, rng = mulberry32(5), oct = [4, 8, 16].map((k) => ({ k, g: Float32Array.from({ length: k ** 3 }, rng) })), vox = new Uint8Array(N ** 3);
  const at = (o, x, y, z) => { const k = o.k, f = (v) => { const q = v / N * k, i = Math.floor(q), t = q - i; return [i % k, (i + 1) % k, t * t * (3 - 2 * t)]; }, [a, b, u] = f(x), [c, d, v] = f(y), [e, h, w] = f(z), G = (i, j, l) => o.g[i + j * k + l * k * k], m = (p, q, t) => p + (q - p) * t; return m(m(m(G(a, c, e), G(b, c, e), u), m(G(a, d, e), G(b, d, e), u), v), m(m(G(a, c, h), G(b, c, h), u), m(G(a, d, h), G(b, d, h), u), v), w); };
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) vox[x + y * N + z * N * N] = 255 * (at(oct[0], x, y, z) * 0.55 + at(oct[1], x, y, z) * 0.3 + at(oct[2], x, y, z) * 0.15);
  const tex = new RawTexture3D(vox, N, N, N, Constants.TEXTUREFORMAT_R, scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
  tex.wrapU = tex.wrapV = tex.wrapR = Texture.WRAP_ADDRESSMODE;
  const mat = new ShaderMaterial('smoke', scene, { vertex: 'puff', fragment: 'puff' }, { attributes: ['position', 'puff', 'info'], uniforms: ['viewProjection', 'camR', 'camU', 'sunV', 'time', 'day', 'airTone', 'airShape'], samplers: ['noise3'], defines: [`#define STEPS ${mobile ? 4 : 7}`], needAlphaBlending: true });
  mat.setTexture('noise3', tex); mat.backFaceCulling = false; mat.disableDepthWrite = true; mesh.material = mat; mesh.setEnabled(false);

  const live = [], list = [], tone = new Vector4(), shape = new Vector4(), R = new Vector3(), U = new Vector3(), F = new Vector3(), S = new Vector3();
  let time = 0;
  const add = (x, y, z, s, d, shade, seed, ground) => list.push({ x, y, z, s, d, shade, seed, ground, far: 0 });
  const spawn = (o) => { if (live.length > CAP * 0.6) live.shift(); live.push({ age: 0, seed: Math.random() * 9, vx: 0, vy: 0, vz: 0, grow: 1.4, life: 1, dens: 1.4, shade: 0.8, ...o }); };
  return {
    // dust thrown up behind a wheel or by a landing
    kick(x, y, n, shade, power = 1) { for (let i = 0; i < n; i++) spawn({ x: x + (Math.random() - 0.5) * 0.5, y: y + 0.1, z: (Math.random() - 0.5) * 0.6, vx: (Math.random() - 0.7) * 2.4 * power, vy: 0.35 + Math.random() * 0.9 * power, vz: (Math.random() - 0.5) * 1.3 * power, size: 0.14 + Math.random() * 0.12, grow: 0.95 * power, life: 0.6 + Math.random() * 0.6, dens: 0.8, shade, ground: y }); },
    // what is left hanging in the air where the bike came apart
    burst(x, y, vx) {
      for (let i = 0; i < (mobile ? 7 : 11); i++) { const a = Math.random() * 6.283, p = 0.6 + Math.random() * 1.8; spawn({ x: x + Math.cos(a) * 0.4, y: y + 0.5 + Math.random() * 0.5, z: Math.sin(a) * 0.4, vx: vx * (0.1 + Math.random() * 0.62) + Math.cos(a) * p, vy: 0.5 + Math.random() * 1.1, vz: Math.sin(a) * p * 0.7, size: 0.3 + Math.random() * 0.25, grow: 0.8, life: 1.8 + Math.random() * 1.4, dens: 0.95, shade: 0.46 + Math.random() * 0.2, ground: y }); }
      this.kick(x, y, 5, 0.8, 1.5);
    },
    clear() { live.length = 0; },
    // fires: the level's chimneys near the camera. wind 0..1, day 0..1
    update(dt, fires, focusX, wind, day) {
      time += dt; list.length = 0;
      for (const f of fires) {
        if (f.x < focusX - 75 || f.x > focusX + 105) continue;
        const k = FIRE[f.kind], n = mobile ? Math.ceil(k.n * 0.6) : k.n;
        for (let i = 0; i < n; i++) {
          const q = time / k.life + i / n + f.x * 0.13, a = q - Math.floor(q), cyc = Math.floor(q) * 0.37 + i * 1.73 + f.x, up = 1 - Math.exp(-2.3 * a), lean = 1 + wind * 5;
          add(f.x - k.drift * k.life * (0.25 * a + 0.75 * a * a) * lean + Math.sin(cyc * 5 + a * 4) * 0.12 * k.s1 * a, f.y + k.rise * up / (1 + wind * 0.9), f.z + Math.cos(cyc * 3 + a * 3) * 0.12 * k.s1 * a, k.s0 + (k.s1 - k.s0) * Math.sqrt(a), k.dens * Math.pow(1 - a, 1.35) * Math.min(1, a / 0.05), k.shade, (cyc * 0.61) % 7, f.y - 40);
        }
      }
      for (let i = live.length - 1; i >= 0; i--) {
        const p = live[i]; p.age += dt; if (p.age >= p.life) { live.splice(i, 1); continue; }
        const drag = Math.exp(-dt * 1.9); p.vx *= drag; p.vz *= drag; p.vy = p.vy * drag + 0.25 * dt; p.x += (p.vx - wind * 5) * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        const a = p.age / p.life; add(p.x, p.y, p.z, p.size + p.grow * Math.sqrt(p.age), p.dens * Math.pow(1 - a, 1.3) * Math.min(1, p.age / 0.05), p.shade, p.seed, p.ground - 0.1);
      }
      mesh.setEnabled(list.length > 0); if (!list.length) return;
      const cam = scene.activeCamera, w = cam.getWorldMatrix(); const m = w.m;
      R.set(m[0], m[1], m[2]); U.set(m[4], m[5], m[6]); F.set(m[8], m[9], m[10]);
      for (const p of list) p.far = (p.x - m[12]) * F.x + (p.y - m[13]) * F.y + (p.z - m[14]) * F.z;
      list.sort((a, b) => b.far - a.far);
      const n = Math.min(CAP, list.length), off = list.length - n;
      for (let i = 0; i < CAP; i++) { const p = i < n ? list[i + off] : null; for (let k = 0; k < 4; k++) { const j = i * 16 + k * 4; if (!p) { puff[j + 3] = 0; continue; } puff[j] = p.x; puff[j + 1] = p.y; puff[j + 2] = p.z; puff[j + 3] = p.s; info[j] = p.d; info[j + 1] = p.shade; info[j + 2] = p.seed; info[j + 3] = p.ground; } }
      bufP.update(puff); bufI.update(info);
      S.set(-Vector3.Dot(sunDir, R), -Vector3.Dot(sunDir, U), Vector3.Dot(sunDir, F));
      mat.setVector3('camR', R); mat.setVector3('camU', U); mat.setVector3('sunV', S); mat.setFloat('time', time % 1000); mat.setFloat('day', 0.17 + 0.83 * day);
      tone.set(air.r, air.g, air.b, air.max); shape.set(air.density, air.base, air.fall, 7); mat.setVector4('airTone', tone); mat.setVector4('airShape', shape);
    },
    get count() { return list.length; },
  };
}
