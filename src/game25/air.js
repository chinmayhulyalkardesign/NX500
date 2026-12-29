// Atmospheric perspective. The further something stands behind the road, the more of the air's own light is
// mixed into it: paler, flatter, a little cooler. Haze is thickest near the ground, so hills rise out of it.
// Depth is measured sideways from the road and never along it, so nothing on the road is ever hazed.
import { MaterialPluginBase } from '@babylonjs/core';

export const air = { density: 0.01, base: 0, fall: 0.024, r: 0.94, g: 0.94, b: 0.95, max: 0.86 };
// how much air each region has: thin and cold in Kashmir, winter haze on the plains, smog over Delhi, sea air at the cape
const AIR = { himalaya: 0.42, punjab: 1.35, city: 1.6, chambal: 1.0, satpura: 1.25, telangana: 0.8, tamil: 1.3, cape: 1.0, pune: 0.9, ghats: 1.3, valley: 1.2, kaas: 0.7, creeks: 1.0 };
export const airOf = (id) => AIR[id] ?? 1;
const START = 7;                   // metres behind the centre line where it begins

class AirPlugin extends MaterialPluginBase {
  constructor(material, strength) { super(material, 'Air', 210, { AIR: false }); this.k = strength; this._enable(true); }
  prepareDefines(defines) { defines.AIR = true; }
  getClassName() { return 'AirPlugin'; }
  getUniforms() { return { ubo: [{ name: 'airTone', size: 4, type: 'vec4' }, { name: 'airShape', size: 4, type: 'vec4' }], fragment: '#ifdef AIR\nuniform vec4 airTone; uniform vec4 airShape;\n#endif' }; }
  bindForSubMesh(ubo) { ubo.updateFloat4('airTone', air.r, air.g, air.b, air.max); ubo.updateFloat4('airShape', air.density * this.k, air.base, air.fall, START); }
  getCustomCode(type) {
    return type !== 'fragment' ? null : {
      CUSTOM_FRAGMENT_BEFORE_FOG: `
#ifdef AIR
{ float back = max(0.0, -vPositionW.z - airShape.w);
  float low = exp(-max(0.0, vPositionW.y - airShape.y) * airShape.z);
  color.rgb = mix(color.rgb, airTone.rgb, airTone.w * (1.0 - exp(-back * airShape.x * low))); }
#endif`,
    };
  }
}
export const breathe = (material, strength = 1) => new AirPlugin(material, strength);
