import { REDUCED_MOTION } from '../core/math';
import type { Uniforms } from '../core/types';

export class FilmGrainPass {
  uniforms: Uniforms;

  static GLSL = /* glsl */`
    uniform float uGrain, uGrainFrame, uGrainSize;
    float grainHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float grainCell(vec2 p) { return grainHash(p) + grainHash(p + 71.7) - 1.; } // sebaran segitiga, jarang ekstrem
    vec3 grain(vec3 c) {
      vec2 p = gl_FragCoord.xy / uGrainSize + uGrainFrame * vec2(37.3, 17.9), i = floor(p), f = smoothstep(0., 1., fract(p));
      float n = mix(mix(grainCell(i), grainCell(i + vec2(1, 0)), f.x), mix(grainCell(i + vec2(0, 1)), grainCell(i + vec2(1, 1)), f.x), f.y);
      return c * max(1. + n * uGrain / (1. + luma(c) * .6), 0.); // sebanding cahaya; bagian sangat terang hampir bersih
    }`;

  constructor() { this.uniforms = { uGrain: { value: 0 }, uGrainFrame: { value: 0 }, uGrainSize: { value: 1 } }; }
  sync(amount: number) { this.uniforms.uGrain.value = amount; }
  setSize(height: number) { this.uniforms.uGrainSize.value = Math.max(1, height / 900); }
  update(time: number) { this.uniforms.uGrainFrame.value = REDUCED_MOTION ? 0 : Math.floor(time * 16) % 64; } // 16 pola per detik, lebih lambat dari fps
}
