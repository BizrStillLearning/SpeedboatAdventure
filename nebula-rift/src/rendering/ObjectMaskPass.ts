import * as THREE from 'three';

/** Mask objek yang bergerak bersama kamera (kapal, musuh, rudal): alpha 0 di render target HDR.
    Ditulis oleh material objek itu sendiri, jadi tidak perlu render pass tambahan dan tepinya ikut dihaluskan MSAA. */
export class ObjectMaskPass {
  static GLSL = 'float background(vec4 texel) { return clamp(texel.a, 0., 1.); } // 1 = lingkungan, 0 = objek terlindungi\n';

  static protect(...materials: THREE.Material[]) {
    for (const m of materials) {
      if (m.transparent) { // kaca: warna tetap dicampur seperti biasa, alpha hasil selalu 0
        Object.assign(m, { blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.ZeroFactor });
        continue;
      }
      const before = m.onBeforeCompile;
      m.onBeforeCompile = (shader, renderer) => {
        before(shader, renderer);
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.a = 0.;');
      };
      m.customProgramCacheKey = () => `${before}|mask`;
    }
  }
}
