import { CONFIG } from '../core/config';
import type { NoiseGenerator } from './NoiseGenerator';

/*
 * SNOW SYSTEM: aturan salju, dipakai bersama oleh terrain, shader, dan vegetasi.
 */
export class SnowSystem {
  noise: NoiseGenerator;

  constructor(noise: NoiseGenerator) { this.noise = noise; }

  /** Ketinggian garis salju di satu tempat; berubah perlahan supaya tidak pernah lurus mendatar. */
  line(x: number, z: number) { return CONFIG.snowLine + this.noise.fbm(x, z, 240, 2, 80) * 34; }

  /** Pohon berhenti jauh di bawah salju terendah yang mungkin. */
  allowsTrees(x: number, y: number, z: number) { return y < this.line(x, z) - 24; }

  // Dua syarat: cukup tinggi (vGround.z, diacak noise) dan cukup landai (normal dunia).
  static GLSL = /* glsl */`
    if (vGround.z > -24.) {
      float cover = smoothstep(-4., 14., vGround.z + (macro.b - .5) * 34. + (soft.b - .5) * 14. + (.5 - meso.b) * 8.);
      vec3 lean = normalize(N + bump * .55);
      float snow = cover * smoothstep(.5, .68, lean.y + (soft.b - .5) * .12 + smoothstep(20., 110., vGround.z) * .08);
      vec3 powder = mix(uSnowShade, uSnow, smoothstep(.25, .7, soft.b + lean.y * .3 - .15) * .6 + smoothstep(0., 80., vGround.z) * .4);
      albedo = mix(albedo, powder * (.9 + soft.a * .14), snow);
      bump = mix(bump, softBump * .8 + bump * .22, snow); rough = mix(rough, .82 + soft.a * .12, snow); occlusion = mix(occlusion, 1., snow);
    }`;
}
