import * as THREE from 'three';
import { CONFIG } from '../core/config';
import type { Uniforms } from '../core/types';

/** Kamera frame lalu dan sekarang, digabung menjadi satu matriks: posisi piksel sekarang -> posisinya di frame lalu. */
export class MotionVectorPass {
  uniforms: Uniforms;
  previous: { world: THREE.Matrix4; projection: THREE.Matrix4; };
  inverse: THREE.Matrix4;
  ready: boolean;

  static GLSL = /* glsl */`
    uniform sampler2D tDepth; uniform mat4 uReproject; uniform vec2 uClip;
    float viewDistance(float z) { return uClip.x * uClip.y / (uClip.y - z * (uClip.y - uClip.x)); }
    // Titik dunia dibangun ulang dari depth, lalu diproyeksikan dengan kamera frame sebelumnya.
    vec2 motionVector(vec2 uv, float z) {
      vec4 before = uReproject * vec4(vec3(uv, z) * 2. - 1., 1.);
      return uv - (before.xy / before.w * .5 + .5);
    }`;

  constructor(depthTexture: THREE.DepthTexture | null) {
    this.uniforms = { tDepth: { value: depthTexture }, uReproject: { value: new THREE.Matrix4() }, uClip: { value: new THREE.Vector2(0.5, 2000) } };
    this.previous = { world: new THREE.Matrix4(), projection: new THREE.Matrix4() }; // posisi + orientasi, dan proyeksi
    this.inverse = new THREE.Matrix4();
    this.reset();
  }

  reset() { this.ready = false; this.uniforms.uReproject.value.identity(); }

  /** Panggil sekali per langkah, setelah kamera final (termasuk getaran) diketahui. */
  track(camera: THREE.PerspectiveCamera) {
    const { previous, inverse, uniforms } = this, from = previous.world.elements, to = camera.matrixWorld.elements;
    from[14] += Math.round((to[14] - from[14]) / CONFIG.period) * CONFIG.period; // dunia baru saja kembali ke awal periode
    const jump = Math.hypot(to[12] - from[12], to[13] - from[13], to[14] - from[14]);
    if (!this.ready || jump > 12) { previous.world.copy(camera.matrixWorld); previous.projection.copy(camera.projectionMatrix); }
    uniforms.uReproject.value.copy(previous.projection).multiply(inverse.copy(previous.world).invert())
      .multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    uniforms.uClip.value.set(camera.near, camera.far);
    previous.world.copy(camera.matrixWorld); previous.projection.copy(camera.projectionMatrix);
    this.ready = true;
  }
}
