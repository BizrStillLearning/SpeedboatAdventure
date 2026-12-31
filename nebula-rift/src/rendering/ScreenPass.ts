import * as THREE from 'three';
import { CONFIG } from '../core/config';
import type { Uniforms } from '../core/types';

/*
 * CINEMATIC POST PROCESSING
 * scene HDR + depth + mask -> motion blur -> partikel -> bloom -> grading, vinyet, grain -> ACES -> sRGB
 * Seluruh rantai bekerja dalam HDR linear; tone mapping hanya terjadi sekali, di pass terakhir.
 */
/** Kotak layar penuh yang dipakai semua pass. */
export class ScreenPass {
  uniforms: Uniforms;
  material: THREE.ShaderMaterial;

  static scene = new THREE.Scene();
  static camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** Render target half float tersedia. Bila tidak, scene disimpan sebagai akar kuadrat dari warna / 4 di target 8 bit,
      jadi cahaya sampai empat kali putih tetap ada untuk bloom dan tone mapping. */
  static hdr = true;
  static useLdr() {
    ScreenPass.hdr = false;
    THREE.ShaderChunk.colorspace_fragment = `
      #ifdef FINAL_PASS
        ${THREE.ShaderChunk.colorspace_fragment}
      #else
        gl_FragColor.rgb = ${ScreenPass.encode('gl_FragColor.rgb')};
      #endif`;
  }
  /** Environment map (PMREM) menuntut target half float, dan termahal per piksel, jadi profil ringan juga tidak memakainya. */
  static get environment() { return ScreenPass.hdr && CONFIG.graphics.environment; }

  /** Ekspresi GLSL untuk menulis warna linear ke target scene. */
  static encode(color: string) { return ScreenPass.hdr ? color : `sqrt(clamp(${color} * .25, 0., 1.))`; }

  static quad: THREE.Mesh | null = null;

  constructor(uniforms: Uniforms, body: string, options: THREE.ShaderMaterialParameters = {}) {
    this.uniforms = { tInput: { value: null }, uTexel: { value: new THREE.Vector2() }, ...uniforms };
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false, ...options,
      vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
      fragmentShader: `uniform sampler2D tInput; uniform vec2 uTexel; varying vec2 vUv;
        vec3 decode(vec3 c) { return ${ScreenPass.hdr ? 'c' : 'c * c * 4.'}; }
        const float BLOOM = ${ScreenPass.hdr ? '1.' : '.25'}; // skala simpan bloom
        float luma(vec3 c) { return dot(c, vec3(.2126, .7152, .0722)); }
        vec3 at(float x, float y) { return texture2D(tInput, vUv + uTexel * vec2(x, y)).rgb; }\n${body}`,
    });
    if (!ScreenPass.quad) {
      ScreenPass.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
      ScreenPass.quad.frustumCulled = false;
      ScreenPass.scene.add(ScreenPass.quad);
    }
  }

  draw(renderer: THREE.WebGLRenderer, input: THREE.WebGLRenderTarget, output: THREE.WebGLRenderTarget | null) {
    this.uniforms.tInput.value = input.texture;
    this.uniforms.uTexel.value.set(1 / input.width, 1 / input.height);
    ScreenPass.quad!.material = this.material;
    renderer.setRenderTarget(output);
    renderer.render(ScreenPass.scene, ScreenPass.camera);
  }
}
