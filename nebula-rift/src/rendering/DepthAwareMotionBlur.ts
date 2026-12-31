import { CONFIG } from '../core/config';
import { REDUCED_MOTION, damp, lerp, smooth } from '../core/math';
import { MotionVectorPass } from './MotionVectorPass';
import { ObjectMaskPass } from './ObjectMaskPass';
import { ScreenPass } from './ScreenPass';

export class DepthAwareMotionBlur {
  motion: MotionVectorPass;
  quality: number;
  strength: number;
  pass: ScreenPass;

  constructor(motion: MotionVectorPass) {
    this.motion = motion;
    this.quality = 1; // diturunkan otomatis pada perangkat lambat; 0 = mati
    this.strength = 0;
    this.pass = new ScreenPass({ ...motion.uniforms, uBlur: { value: 0 }, uMaxRadius: { value: 0 }, uSamples: { value: 0 }, uView: { value: 0 } }, `
      ${MotionVectorPass.GLSL} ${ObjectMaskPass.GLSL}
      uniform float uBlur, uMaxRadius; uniform int uSamples, uView;
      void main() {
        vec4 center = texture2D(tInput, vUv);
        if (uSamples == 0 && uView == 0) { gl_FragColor = vec4(center.rgb, 1.); return; }
        float z = texture2D(tDepth, vUv).x, depth = viewDistance(z), free = background(center);
        float aspect = uTexel.y / uTexel.x;
        // Jarak menengah dan jauh dilemahkan lagi di atas paralaks alaminya; langit hampir tajam.
        vec2 v = motionVector(vUv, z) * uBlur * mix(.12, 1., 1. - smoothstep(50., 600., depth));
        float size = length(v * vec2(aspect, 1.));
        v *= uMaxRadius * (1. - exp(-size / uMaxRadius)) / max(size, 1e-6); // mendekati batas dengan halus, tidak pernah melewatinya
        gl_FragColor = vec4(center.rgb, 1.);
        if (uView > 0) { // tampilan uji, lihat CinematicPostProcessing.view()
          gl_FragColor.rgb = uView == 1 ? vec3(abs(v) * 20., 0.) * free : uView == 2 ? vec3(1. - free) : vec3(depth / 400.);
          return;
        }
        if (uSamples == 0 || free < .004 || min(size, uMaxRadius) < uTexel.y) return; // kapal dan piksel diam: salin apa adanya
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5, total = 0.;
        vec3 sum = vec3(0.);
        for (int i = 0; i < 16; i++) {
          if (i >= uSamples) break;
          float t = (float(i) + .5 + jitter) / float(uSamples) - .5;
          vec2 uv = clamp(vUv + v * t, uTexel, 1. - uTexel);
          vec4 s = texture2D(tInput, uv);
          float other = viewDistance(texture2D(tDepth, uv).x);
          // Tepi kapal ditolak (cakupan MSAA paling tinggi 0.75), air di atas bangkai tenggelam (0.96) tetap ikut.
          // Permukaan yang jauh lebih jauh bergerak lebih lambat, jadi tidak sampai ke piksel ini.
          float w = smoothstep(.78, .92, background(s)) * clamp(1. + (depth / other - abs(t) * 2.) * 4., 0., 1.) * (1.15 - abs(t) * 2.); // bobot meruncing: ujung jejak memudar halus
          sum += s.rgb * w; total += w;
        }
        if (total > .01) gl_FragColor.rgb = mix(center.rgb, sum / total, free);
      }`);
  }

  /** Kekuatan mengikuti kecepatan kapal. Dibagi dt, jadi panjang jejak sama pada fps berapa pun. */
  update(dt: number, speed: number) {
    const { minSpeed, maxSpeed, minStrength, maxStrength, shutter, maxRadius } = CONFIG.motionBlur, samples = CONFIG.graphics.blurSamples, { uniforms } = this.pass;
    const wanted = lerp(minStrength, maxStrength, smooth(minSpeed, maxSpeed, speed));
    this.strength = damp(this.strength, REDUCED_MOTION ? 0 : wanted, 2.5, dt);
    uniforms.uBlur.value = dt > 0 ? this.strength * shutter / dt : 0;
    uniforms.uMaxRadius.value = maxRadius;
    uniforms.uSamples.value = this.strength > 0.01 ? Math.round(samples * this.quality) : 0;
  }
}
