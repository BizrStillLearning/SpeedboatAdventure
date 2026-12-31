import type { Uniforms } from '../core/types';

export class VignettePass {
  uniforms: Uniforms;

  static GLSL = /* glsl */`
    uniform float uVignette;
    float vignette(vec2 uv) { float r = length(uv - .5) * 1.41421; return 1. - uVignette * smoothstep(.35, 1.15, r); }`;

  constructor() { this.uniforms = { uVignette: { value: 0 } }; }
  sync(amount: number) { this.uniforms.uVignette.value = amount; }
}
