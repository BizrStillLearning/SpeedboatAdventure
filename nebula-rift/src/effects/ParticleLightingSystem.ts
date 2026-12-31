import * as THREE from 'three';
import { AtmosphericScattering } from '../rendering/AtmosphericScattering';
import type { Uniforms } from '../core/types';
import type { CinematicPostProcessing } from '../rendering/CinematicPostProcessing';
import type { LightingSystem } from '../rendering/LightingSystem';

/*
 * PARTICLE LIGHTING: matahari, atmosfer, dan kedalaman scene untuk semua partikel.
 */
export class ParticleLightingSystem {
  maxPoint: number;
  uniforms: typeof AtmosphericScattering.UNIFORMS & Uniforms;

  static get VERTEX() { return /* glsl */`
    ${AtmosphericScattering.GLSL}
    varying vec3 vAir, vHaze, vSunView; varying float vSunlit, vForward;
    void lightParticle(vec3 p, float emissive) {
      vSunlit = sunVisibility(p);
      vAir = airTransmittance(p);                                        // sama dengan yang dipakai gunung
      vHaze = emissive > .5 ? vec3(0.) : aerialPerspective(vec3(0.), p, vSunlit); // cahaya aditif hanya diserap, tidak menambah kabut
      vSunView = (viewMatrix * vec4(uSunDir, 0.)).xyz;
      vForward = pow(max(dot(normalize(p - cameraPosition), uSunDir), 0.), 5.);
    }`; }

  static DEPTH = /* glsl */`
    uniform sampler2D tDepth; uniform vec2 uResolution, uClip;
    // 0 saat partikel menyentuh atau berada di belakang permukaan, 1 bila berjarak lebih dari softness.
    float softDepth(float depth, float softness) {
      float z = texture2D(tDepth, gl_FragCoord.xy / uResolution).x;
      float scene = uClip.x * uClip.y / (uClip.y - z * (uClip.y - uClip.x));
      return clamp((scene - depth) / softness, 0., 1.);
    }`;

  static FRAGMENT = /* glsl */`
    ${ParticleLightingSystem.DEPTH}
    uniform vec3 uParticleSun, uParticleAmbient; varying vec3 vAir, vHaze, vSunView; varying float vSunlit, vForward;
    // thin: 1 di tepi tipis. Cahaya dari belakang menembus bagian tipis dan menjadi garis tepi hangat.
    vec3 lightVolume(vec3 albedo, vec3 normal, float thin) {
      float wrap = max(dot(normal, vSunView) * .6 + .4, 0.);
      return albedo * (uParticleAmbient * (.75 + .25 * normal.y) + uParticleSun * vSunlit * wrap)
        + uParticleSun * vSunlit * vForward * thin * (.12 + albedo * .5);
    }`;

  constructor(renderer: THREE.WebGLRenderer, post: CinematicPostProcessing, noise: THREE.Texture) {
    this.maxPoint = renderer.getContext().getParameter(renderer.getContext().ALIASED_POINT_SIZE_RANGE)[1];
    this.uniforms = {
      ...AtmosphericScattering.UNIFORMS, uTime: { value: 0 }, uScale: { value: 1 }, uMaxPoint: { value: this.maxPoint }, uCameraVelocity: { value: new THREE.Vector3() },
      tDepth: { value: post.target.depthTexture }, tNoise: { value: noise }, uResolution: { value: new THREE.Vector2(1, 1) }, uClip: { value: new THREE.Vector2(0.5, 2000) },
      uParticleSun: { value: new THREE.Color() }, uParticleAmbient: { value: new THREE.Color() },
    };
  }

  /** Dipanggil saat mulai dan setiap kali matahari diubah. */
  sync({ sun, ambient }: LightingSystem) {
    this.uniforms.uParticleSun.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
    this.uniforms.uParticleAmbient.value.copy(ambient.color).multiplyScalar(ambient.intensity * 1.5);
  }

  resize(width: number, height: number, camera: THREE.PerspectiveCamera) {
    this.uniforms.uResolution.value.set(width, height);
    this.uniforms.uClip.value.set(camera.near, camera.far);
    this.uniforms.uScale.value = height / (2 * Math.tan(camera.fov * Math.PI / 360));
  }
}
