import type * as THREE from 'three';
import type { EnemyAircraft } from '../enemy/EnemyAircraft';
import type { EnemyTank } from '../enemy/EnemyTank';

/** Titik di koordinat sungai: z searah arus, lat menyamping (+ = kiri layar), y ke atas. */
export interface RiverPoint { z: number; lat: number; y: number }

export interface RiverSample { x: number; slope: number; cos: number; curve: number }

/** Bentuk lembah di satu titik, lihat TerrainGenerator.valley. */
export interface Valley { half: number; edge: number; steep: number; beach: number; cliffWidth: number; cliffHeight: number }

export type Triple = [number, number, number];

/** Rentang [terkecil, terbesar]. */
export type Range = [number, number];

/** Masukan pemain; steer positif = kiri, throttle positif = gas. Keduanya -1..1. */
export interface Controls { steer: number; throttle: number }

export type DamageSource = 'missile' | 'bullet' | 'cliff';
export type EnemyState = 'idle' | 'patrol' | 'detect' | 'aim' | 'attack' | 'evade' | 'damage' | 'destroyed';
export type EnemyPlan = 'gun' | 'missile';
export type EnemyType = 'aircraft' | 'tanks';
export type Enemy = EnemyAircraft | EnemyTank;
export type StateName = 'menu' | 'playing' | 'paused' | 'dying' | 'over';

export interface EnemyKind { name: string; health: number; radius: number; score: number }
export interface EnemyModel { group: THREE.Group; glow: THREE.Object3D; turret?: THREE.Object3D }

export interface Flare extends RiverPoint { vz: number; vlat: number; vy: number; life: number; position: THREE.Vector3; debt?: number }

/** Benda yang meninggalkan jejak partikel. */
export interface Trailed { mesh: THREE.Object3D; from: THREE.Vector3; next: number; puffs: number }

/** Pecahan partikel yang menunggu genap satu, dipakai EffectsManager.meter. */
export interface Metered { debt?: number }

export interface Missile extends RiverPoint, Trailed {
  dir: THREE.Vector3; spin: THREE.Vector3; life: number; speed: number; turn: number; rate: number;
  distance: number | null; decoy: Flare | null; blind: boolean; counted: boolean;
}

export interface Shot extends RiverPoint, Trailed { life: number; vlat: number; vy: number; target: Enemy | null }
export interface Bullet extends RiverPoint { life: number; vz: number; vlat: number; vy: number; near: boolean }

/** Shader yang diterima onBeforeCompile. */
export type Shader = THREE.WebGLProgramParametersWithUniforms;
export type Uniforms = Record<string, THREE.IUniform>;
