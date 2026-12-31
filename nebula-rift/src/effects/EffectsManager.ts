import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { seededRandom } from '../core/math';
import { AfterburnerSystem } from './AfterburnerSystem';
import { ExplosionSystem } from './ExplosionSystem';
import { GPUParticleSystem } from './GPUParticleSystem';
import { MissileTrailSystem } from './MissileTrailSystem';
import { ParticleLightingSystem } from './ParticleLightingSystem';
import { WaterImpactSystem } from './WaterImpactSystem';
import type { Flare, Metered } from '../core/types';
import type { CameraController } from '../player/CameraController';
import type { Speedboat } from '../player/Speedboat';
import type { CinematicPostProcessing } from '../rendering/CinematicPostProcessing';
import type { LightingSystem } from '../rendering/LightingSystem';
import type { MaterialLibrary } from '../world/MaterialLibrary';
import type { RiverPath } from '../world/RiverPath';
import type { WaterSystem } from '../world/WaterSystem';
import type { SignalType } from '../audio/AudioManager';
import type { ParticleKind } from './particles';

/*
 * EFFECTS MANAGER: menghubungkan kejadian tempur dengan semua sistem efek.
 */
export interface EffectsDependencies {
  scene: THREE.Scene; path: RiverPath; camera: CameraController; materials: MaterialLibrary; lighting: LightingSystem; post: CinematicPostProcessing;
  renderer: THREE.WebGLRenderer; boat: Speedboat; water: WaterSystem;
}

export class EffectsManager {
  random: () => number;
  systems: GPUParticleSystem[];

  path: RiverPath;
  camera: CameraController;
  signal: (type: SignalType, data?: any) => void;
  time: number;
  density: number;
  v: THREE.Vector3;
  v2: THREE.Vector3;
  lighting: ParticleLightingSystem;
  haze: GPUParticleSystem;
  glow: GPUParticleSystem;
  overlay: THREE.Scene<THREE.Object3DEventMap>;
  explosions: ExplosionSystem;
  trails: MissileTrailSystem;
  afterburner: AfterburnerSystem;
  water: WaterImpactSystem;
  seeded: () => number;

  constructor({ scene, path, camera, materials, lighting, post, renderer, boat, water }: EffectsDependencies) {
    this.path = path; this.camera = camera;
    this.signal = () => {}; // kejadian untuk audio, dipasang oleh Game
    this.time = 0; this.density = CONFIG.graphics.particles; // density diturunkan otomatis pada perangkat lambat
    this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3();
    this.reseed();
    this.lighting = new ParticleLightingSystem(renderer, post, materials.smokeMap);
    this.lighting.sync(lighting);
    const material = GPUParticleSystem.material(this.lighting), random = () => this.seeded(), points = (g: THREE.BufferGeometry) => new THREE.Points(g, material);
    this.random = random;
    this.haze = new GPUParticleSystem(Math.round(4096 * CONFIG.graphics.particles), points, { random, camera: camera.view }); // asap dan air
    this.glow = new GPUParticleSystem(Math.round(2560 * CONFIG.graphics.particles), points, { random, camera: camera.view }); // api dan cahaya, digambar di atas asap
    this.glow.mesh.renderOrder = 1;
    this.overlay = new THREE.Scene().add(this.haze.mesh, this.glow.mesh);
    post.overlay = this.overlay;
    this.explosions = new ExplosionSystem(this, scene, materials.debris);
    this.trails = new MissileTrailSystem(this);
    this.afterburner = new AfterburnerSystem(this, boat);
    this.overlay.add(this.afterburner.mesh);
    this.water = new WaterImpactSystem(this, water.uniforms.uImpact.value);
    this.systems = [this.haze, this.glow, this.explosions.debris];
  }

  reseed() { this.seeded = seededRandom(CONFIG.seed + 7); }

  reset() {
    this.reseed();
    for (const s of this.systems) s.clear();
    this.water.clear();
    this.explosions.light.intensity = 0;
  }

  /** Jumlah partikel menurut performa perangkat dan jarak dari kamera. */
  count(base: number, pos: THREE.Vector3) { return Math.ceil(base * this.density * (pos.distanceTo(this.camera.view.position) > 150 ? 0.6 : 1)); }

  /** Ubah laju (partikel per detik x dt) menjadi jumlah bulat; sisanya disimpan untuk frame berikutnya. */
  meter(owner: Metered, amount: number) {
    const total = (owner.debt || 0) + amount, whole = Math.floor(total);
    owner.debt = total - whole;
    return whole;
  }

  /** Saat dunia kembali ke awal periode. Partikel tidak disentuh: shader memilih salinan periodik terdekat. */
  shift(dz: number) { this.explosions.light.position.z += dz; }

  /** Kilat di mulut laras; vel = kecepatan penembak. */
  muzzle(pos: THREE.Vector3, vel: THREE.Vector3, flame: ParticleKind, sparks: ParticleKind | null) {
    const { random, time, glow } = this;
    glow.spawn(flame, time, pos, vel.x, 0, vel.z, 0.1, flame === 'burner' ? 1.7 : 1.9);
    if (sparks) for (let i = 0; i < 4; i++) glow.spawn(sparks, time, pos, vel.x * 1.2 + random() * 12 - 6, random() * 8 - 3, vel.z * 1.2 + random() * 12 - 6, 0.25, 0.08);
  }

  /** Percikan di titik kena. */
  sparks(pos: THREE.Vector3, vel: THREE.Vector3, kind: ParticleKind, amount: number) {
    const { random, time, glow } = this;
    glow.spawn(kind === 'spark' ? 'burner' : 'plume', time, pos, vel.x, 0, vel.z, 0.1, 1.6);
    for (let n = this.count(amount, pos); n > 0; n--) glow.spawn(kind, time, pos, vel.x + random() * 26 - 13, random() * 14 - 2, vel.z + random() * 26 - 13, 0.25 + random() * 0.35, 0.07 + random() * 0.07);
  }

  /** Peluru jatuh ke air. */
  spatter(pos: THREE.Vector3) { const { random, time, haze } = this; for (let i = 0; i < 4; i++) haze.spawn('splash', time, pos, random() * 3 - 1.5, 4 + random() * 5, random() * 3 - 1.5, 0.5, 0.3); }

  /** Flare: inti putih panas, percikan, dan asap. */
  flare(f: Flare, dt: number, heat: number) {
    const { random, time, glow, haze } = this, p = f.position, r = (s: number) => (random() - 0.5) * s;
    for (let n = this.meter(f, dt * 75); n > 0; n--) {
      glow.spawn('decoy', time, p, r(2), r(2), f.vz * 0.6, 0.14, (1.5 + random() * 0.8) * (0.3 + 0.7 * heat));
      if (random() < 0.7) glow.spawn('spark', time, p, r(16), r(12), f.vz * 0.5 + r(12), 0.3 + random() * 0.5, 0.07, heat);
      if (random() < 0.35) haze.spawn('trail', time, p, r(2), 1, f.vz * 0.3, 1.2 + random(), 0.8);
    }
  }

  update(dt: number, boat: Speedboat) {
    const { lighting } = this;
    if (boat.alive) { this.water.hull(dt, boat); this.afterburner.update(dt); }
    this.afterburner.mesh.visible = boat.alive;
    boat.engineLight.intensity *= boat.alive ? 1 : 0;
    this.explosions.update(dt);
    lighting.uniforms.uTime.value = this.time;
    lighting.uniforms.uCameraVelocity.value.copy(boat.velocity);
    for (const s of this.systems) s.flush(this.time);
  }
}
