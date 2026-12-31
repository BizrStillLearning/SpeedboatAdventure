import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { REFLECTED } from '../core/geometry';
import { TAU, damp } from '../core/math';
import { AtmosphericScattering } from '../rendering/AtmosphericScattering';
import { GPUParticleSystem } from './GPUParticleSystem';
import { PARTICLE_MOTION_GLSL } from './particles';
import type { Range } from '../core/types';
import type { EffectsManager } from './EffectsManager';
import type { ParticleKind } from './particles';

/*
 * EXPLOSION SYSTEM: kilat, bola api, percikan, serpihan, dan asap gelap.
 */
export interface Burning { position: THREE.Vector3; velocity: THREE.Vector3; debt?: number }

export class ExplosionSystem {
  fx: EffectsManager;
  debris: GPUParticleSystem;
  light: THREE.PointLight;

  constructor(fx: EffectsManager, scene: THREE.Scene, material: THREE.Material) {
    this.fx = fx;
    // Serpihan: mesh instanced yang posisi dan putarannya juga dihitung vertex shader.
    material.onBeforeCompile = shader => {
      AtmosphericScattering.apply(shader);
      shader.uniforms.uTime = fx.lighting.uniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec3 aOrigin; ${PARTICLE_MOTION_GLSL}`)
        .replace('#include <begin_vertex>', `
          float age = uTime - aBirth.x, seed = aBirth.z, turn = age * (5. + seed * 14.);
          vec3 axis = normalize(vec3(sin(seed * 41.), cos(seed * 67.), sin(seed * 23. + 1.)));
          vec3 local = position * aBirth.w * vec3(1., .45 + seed * .5, 1.3) * step(0., age) * step(age, aBirth.y);
          local = local * cos(turn) + cross(axis, local) * sin(turn) + axis * dot(axis, local) * (1. - cos(turn));
          vec3 transformed = travel(aOrigin, aVelocity, max(age, 0.), seed, MOTION[int(aKind.x + .5)]) + local;`);
    };
    this.debris = new GPUParticleSystem(64, g => new THREE.Mesh(g, material), { shape: new THREE.TetrahedronGeometry(0.45), random: fx.random, camera: fx.camera.view });
    scene.add(this.debris.mesh);
    this.light = new THREE.PointLight(0xffb060, 0, 85, 1.6); // selalu ada, sehingga shader tidak dikompilasi ulang saat ledakan
    this.light.layers.enable(REFLECTED);
    this.light.visible = CONFIG.graphics.pointLights;
    scene.add(this.light);
  }

  burst(pos: THREE.Vector3, vel: THREE.Vector3, scale: number = 1) {
    const { fx } = this, { random, time, glow, haze } = fx, r = (a: number, b: number) => a + random() * (b - a);
    const layer = (system: GPUParticleSystem, kind: ParticleKind, count: number, speed: Range, lift: number, inherit: number, life: Range, size: Range, intensity: number, delay: number) => {
      for (let n = fx.count(count * Math.min(1.2, scale), pos); n > 0; n--) {
        const a = random() * TAU, y = r(-0.45, 1), h = Math.sqrt(1 - y * y), v = r(...speed) * Math.sqrt(scale);
        system.spawn(kind, time, pos, vel.x * inherit + Math.cos(a) * h * v, y * v + lift, vel.z * inherit + Math.sin(a) * h * v, r(...life), r(...size) * scale, intensity, time + r(0, delay));
      }
    };
    glow.spawn('flash', time, pos, vel.x * 0.6, 0, vel.z * 0.6, 0.17, 4 * scale);
    layer(glow, 'fire', 24, [2, 15], 1, 0.7, [0.45, 1], [1.5, 3], 1, 0.08);
    layer(glow, 'spark', 54, [12, 44], 5, 0.7, [0.45, 1.4], [0.1, 0.24], 1, 0.03);
    layer(this.debris, 'debris', 11, [7, 20], 8, 0.75, [1.6, 2.2], [0.5, 1.6], 1, 0);
    layer(haze, 'smoke', 16, [1.5, 9], 2.5, 0.45, [2.2, 4], [1.8, 3.2], 0.9, 0.22);
    fx.signal('explode', { position: pos, scale });
    this.light.position.copy(pos).y += 2;
    this.light.intensity = 900 * scale;
    fx.camera.shake.explode(pos.distanceTo(fx.camera.view.position), scale);
  }

  /** Api dan asap yang keluar dari bangkai saat jatuh. */
  burn(e: Burning, dt: number) {
    const { fx } = this, { random, time } = fx, p = e.position, { x, z } = e.velocity;
    for (let n = fx.meter(e, dt * 46); n > 0; n--) {
      fx.haze.spawn('smoke', time, p, x * 0.4 + random() * 3 - 1.5, 1 + random() * 2, z * 0.4 + random() * 3 - 1.5, 1.1 + random() * 1.3, 0.9 + random(), 0.8);
      if (random() < 0.7) fx.glow.spawn('fire', time, p, x * 0.75, 1, z * 0.75, 0.25 + random() * 0.3, 0.8 + random() * 1.1);
    }
  }

  update(dt: number) { this.light.intensity = damp(this.light.intensity, 0, 9, dt); }
}
