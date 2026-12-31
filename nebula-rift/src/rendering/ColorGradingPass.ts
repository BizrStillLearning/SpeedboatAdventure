import * as THREE from 'three';
import { CONFIG } from '../core/config';
import type { Uniforms } from '../core/types';

/* Grading, vinyet, dan grain hanya menghitung warna per piksel, jadi ketiganya digabung ke satu shader akhir. */
export class ColorGradingPass {
  uniforms: Uniforms;

  static GLSL = /* glsl */`
    uniform float uContrast, uSaturation, uTemperature; uniform vec3 uShadowTint, uHighlightTint, uBalance;
    vec3 grade(vec3 c) {
      c *= uBalance * vec3(1. + uTemperature, 1., 1. - uTemperature);
      float l = max(luma(c), 1e-4);
      // Kontras di sekitar abu-abu tengah (0.18), pada luminance saja agar saturasi tidak ikut naik. Bagian terang dibiarkan: tugas ACES.
      float curved = .18 * pow(l / .18, mix(uContrast, 1., smoothstep(.4, 2.5, l)));
      curved += .0035 * exp(-l * 60.); // lantai hitam sedikit diangkat, detail gelap bertahan
      c = max(mix(vec3(curved), c * curved / l, uSaturation), 0.);
      c *= mix(vec3(1.), uShadowTint / luma(uShadowTint), 1. - smoothstep(.0, .3, l));
      return c * mix(vec3(1.), uHighlightTint / luma(uHighlightTint), smoothstep(.25, 1.6, l));
    }`;

  constructor() {
    this.uniforms = { uContrast: { value: 1 }, uSaturation: { value: 1 }, uTemperature: { value: 0 },
      uShadowTint: { value: new THREE.Vector3() }, uHighlightTint: { value: new THREE.Vector3() }, uBalance: { value: new THREE.Vector3() } };
  }

  sync({ contrast, saturation, temperature, shadowTint, highlightTint, balance }: typeof CONFIG.grading) {
    const u = this.uniforms;
    u.uContrast.value = contrast; u.uSaturation.value = saturation; u.uTemperature.value = temperature;
    u.uShadowTint.value.fromArray(shadowTint); u.uHighlightTint.value.fromArray(highlightTint); u.uBalance.value.fromArray(balance);
  }
}
