import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { BloomPass } from './BloomPass';
import { ColorGradingPass } from './ColorGradingPass';
import { DepthAwareMotionBlur } from './DepthAwareMotionBlur';
import { FilmGrainPass } from './FilmGrainPass';
import { MotionVectorPass } from './MotionVectorPass';
import { ScreenPass } from './ScreenPass';
import { VignettePass } from './VignettePass';

export class CinematicPostProcessing {
  renderer: THREE.WebGLRenderer;
  type: number;
  target: THREE.WebGLRenderTarget<THREE.Texture<unknown, THREE.TextureEventMap>>;
  composite: THREE.WebGLRenderTarget<THREE.Texture<unknown, THREE.TextureEventMap>>;
  motion: MotionVectorPass;
  blur: DepthAwareMotionBlur;
  bloom: BloomPass;
  grading: ColorGradingPass;
  vignette: VignettePass;
  grain: FilmGrainPass;
  final: ScreenPass;
  overlay: THREE.Scene;

  constructor(renderer: THREE.WebGLRenderer, samples: number) {
    this.renderer = renderer;
    const type = this.type = ScreenPass.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.target = new THREE.WebGLRenderTarget(1, 1, { type, samples, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
    this.composite = new THREE.WebGLRenderTarget(1, 1, { type, depthBuffer: false }); // scene setelah motion blur + partikel
    this.motion = new MotionVectorPass(this.target.depthTexture);
    this.blur = new DepthAwareMotionBlur(this.motion);
    this.bloom = new BloomPass(type);
    this.grading = new ColorGradingPass(); this.vignette = new VignettePass(); this.grain = new FilmGrainPass();
    this.final = new ScreenPass({ tBloom: { value: this.bloom.texture }, uStrength: { value: 0 }, ...this.grading.uniforms, ...this.vignette.uniforms, ...this.grain.uniforms }, `
      uniform sampler2D tBloom; uniform float uStrength; ${ColorGradingPass.GLSL} ${VignettePass.GLSL} ${FilmGrainPass.GLSL}
      void main() {
        vec3 c = decode(texture2D(tInput, vUv).rgb) + texture2D(tBloom, vUv).rgb / BLOOM * uStrength;
        c = grain(grade(c) * vignette(vUv));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // Dither setengah tingkat warna, mencegah garis gradasi di langit.
        gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
      }`, { defines: { FINAL_PASS: '' } });
    this.sync();
  }

  /** Salin parameter dari CONFIG ke semua pass. */
  sync() {
    this.renderer.toneMappingExposure = CONFIG.exposure;
    this.final.uniforms.uStrength.value = CONFIG.bloom.strength;
    this.bloom.sync(CONFIG.bloom); this.grading.sync(CONFIG.grading); this.vignette.sync(CONFIG.vignette); this.grain.sync(CONFIG.grain);
  }

  /** 0 = sesuai profil, 1 = sampel motion blur dikurangi separuh, 2 = tanpa motion blur dan grain. */
  setLevel(level: number) { this.blur.quality = [1, 0.5, 0][level]; this.grain.sync(level > 1 ? 0 : CONFIG.grain); }

  /** Tampilan uji dari console: game.post.view('motion' | 'mask' | 'depth'), kosong = normal. */
  view(name: 'motion' | 'mask' | 'depth' | undefined) { this.blur.pass.uniforms.uView.value = name ? { motion: 1, mask: 2, depth: 3 }[name] : 0; }

  setSize(width: number, height: number) {
    this.target.setSize(width, height); this.composite.setSize(width, height);
    this.bloom.setSize(width, height); this.grain.setSize(height);
    this.motion.reset();
  }

  update(dt: number, time: number, camera: THREE.PerspectiveCamera, speed: number) {
    this.motion.track(camera);
    this.blur.update(dt, speed);
    this.grain.update(time);
  }

  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    const { renderer, target, composite } = this;
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    this.blur.pass.draw(renderer, target, composite);
    renderer.autoClear = false;
    renderer.render(this.overlay, camera); // partikel: goresannya sudah searah gerak, jadi tidak diburamkan lagi
    renderer.autoClear = true;
    this.bloom.render(renderer, composite);
    this.final.draw(renderer, composite, null);
  }
}
