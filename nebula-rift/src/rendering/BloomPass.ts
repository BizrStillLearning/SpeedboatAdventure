import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { ScreenPass } from './ScreenPass';

export class BloomPass {
  mips: THREE.WebGLRenderTarget<THREE.Texture<unknown, THREE.TextureEventMap>>[];
  bright: ScreenPass;
  down: ScreenPass;
  up: ScreenPass;

  constructor(type: THREE.TextureDataType) {
    this.mips = Array.from({ length: CONFIG.graphics.bloom.mips }, () => new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false }));
    // Ambang lunak; sampel sangat terang dibobot turun agar kilau satu piksel tidak berkedip.
    this.bright = new ScreenPass({ uThreshold: { value: 1 } }, `
      uniform float uThreshold;
      vec4 pick(vec3 c) {
        c = min(c, vec3(24.)); float l = max(c.r, max(c.g, c.b)), k = clamp((l - uThreshold * .7) / (uThreshold * .6), 0., 1.);
        c *= k * k * max(l - uThreshold * .7, 0.) / max(l, 1e-4);
        return vec4(c, 1.) / (1. + luma(c));
      }
      void main() {
        vec4 s = pick(decode(at(-1., -1.))) + pick(decode(at(1., -1.))) + pick(decode(at(-1., 1.))) + pick(decode(at(1., 1.)));
        gl_FragColor = vec4(s.rgb / s.a * BLOOM, 1.);
      }`);
    this.down = new ScreenPass({}, `void main() { gl_FragColor = vec4(at(0., 0.) * .5 + (at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.)) * .125, 1.); }`);
    this.up = new ScreenPass({ uRadius: { value: 1 } }, `
      uniform float uRadius;
      void main() {
        vec3 c = at(0., 0.) * 4. + (at(-1., 0.) + at(1., 0.) + at(0., -1.) + at(0., 1.)) * 2. + at(-1., -1.) + at(1., -1.) + at(-1., 1.) + at(1., 1.);
        gl_FragColor = vec4(c / 16. * uRadius, 1.);
      }`, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  }

  get texture() { return this.mips[0].texture; }

  sync({ threshold, radius }: typeof CONFIG.bloom) { this.bright.uniforms.uThreshold.value = threshold; this.up.uniforms.uRadius.value = radius; }

  setSize(width: number, height: number) { const { first } = CONFIG.graphics.bloom; this.mips.forEach((m, i) => m.setSize(Math.max(1, width >> (i + first)), Math.max(1, height >> (i + first)))); }

  render(renderer: THREE.WebGLRenderer, source: THREE.WebGLRenderTarget) {
    const { mips } = this;
    this.bright.draw(renderer, source, mips[0]);
    for (let i = 1; i < mips.length; i++) this.down.draw(renderer, mips[i - 1], mips[i]);
    renderer.autoClear = false; // tahap naik menjumlahkan ke tingkat di atasnya
    for (let i = mips.length - 1; i > 0; i--) this.up.draw(renderer, mips[i], mips[i - 1]);
    renderer.autoClear = true;
  }
}
