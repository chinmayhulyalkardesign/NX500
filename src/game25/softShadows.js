// Soft sunlight. Where a thing touches the ground its shadow is crisp; the higher it stands, the wider the blur.
// The engine can do this with random samples, but the grain crawls while you ride and thin things (wires, bamboo)
// break into dots. This keeps its shadow map and swaps the sampling for a fixed, even pattern.
import { ShaderStore, ShadowGenerator } from '@babylonjs/core';
import '@babylonjs/core/Shaders/ShadersInclude/shadowsFragmentFunctions';

const NAME = 'shadowsFragmentFunctions', DEPTH = 169;        // metres between the near and far plane of the sun
const SOFT = `
float softSun(vec4 fromLight,float metric,sampler2D depthSampler,highp sampler2DShadow shadowSampler,float texel,float maxR,float darkness,float edge)
{vec3 clip=fromLight.xyz/fromLight.w;vec3 uvDepth=vec3(0.5*clip+vec3(0.5));uvDepth.z=ZINCLIP;
if(metric<0.0||metric>1.0||uvDepth.x<0.||uvDepth.x>1.||uvDepth.y<0.||uvDepth.y>1.){return 1.0;}
float sum=0.0,n=0.0;
for(int i=0;i<12;i++){float q=(float(i)+0.4)/12.0,a=float(i)*2.3999632;float d=TEXTUREFUNC(depthSampler,uvDepth.xy+vec2(cos(a),sin(a))*sqrt(q)*maxR*texel,0.).r;float w=step(d+0.0009,metric);sum+=d*w;n+=w;}
float lit=0.0;
if(n<3.5){vec2 o=vec2(0.75,0.35)*texel;
lit=0.25*(TEXTUREFUNC(shadowSampler,uvDepth+vec3(o,0.),0.)+TEXTUREFUNC(shadowSampler,uvDepth-vec3(o,0.),0.)+TEXTUREFUNC(shadowSampler,uvDepth+vec3(-o.y,o.x,0.),0.)+TEXTUREFUNC(shadowSampler,uvDepth+vec3(o.y,-o.x,0.),0.));}
else if(n<11.5||(metric-sum/n)*${DEPTH}.0<0.6){
float height=(metric-sum/n)*${DEPTH}.0;
float r=mix(0.9,clamp(1.1+height*1.15,1.2,maxR),smoothstep(0.27,0.6,n/12.0))*texel;
float tw=0.0;for(int i=0;i<20;i++){float q=(float(i)+0.5)/20.0,a=float(i)*2.3999632,w=1.0-0.62*q;lit+=w*TEXTUREFUNC(shadowSampler,uvDepth+vec3(cos(a),sin(a),0.)*sqrt(q)*r,0.);tw+=w;}lit/=tw;}
return computeFallOff(mix(darkness,1.0,lit),clip.xy,edge);}
`;
let ready = false;
{
  let s = ShaderStore.IncludesShadersStore[NAME];
  const args = 'vPositionFromLight,depthMetric,depthSampler,shadowSampler,shadowMapSizeInverse,lightSizeUV,darkness,frustumEdgeFalloff';
  const call = `{return computeShadowWithPCSS(${args},32,64,PoissonSamplers64);}`, head = 'float computeShadowWithPCSS(vec4';
  if (s && s.includes(call) && s.includes(head)) {
    const at = s.lastIndexOf('#define inline', s.indexOf(head)), cut = at > 0 && s.indexOf(head) - at < 40 ? at : s.indexOf(head);
    s = s.slice(0, cut) + SOFT + s.slice(cut);
    ShaderStore.IncludesShadersStore[NAME] = s.replace(call, `{return softSun(${args});}`); ready = true;
  }
}

// full: height-aware. plain: one even softness, for phones and for anything that struggles
export function setShadowQuality(gen, full) {
  if (full && ready) { gen.useContactHardeningShadow = true; gen.filteringQuality = ShadowGenerator.QUALITY_HIGH; gen.contactHardeningLightSizeUVRatio = 15 / gen.mapSize; } else { gen.usePercentageCloserFiltering = true; gen.filteringQuality = ShadowGenerator.QUALITY_MEDIUM; }
  gen.frustumEdgeFalloff = 0.35;            // the moving window ends in a fade, not a line
}
