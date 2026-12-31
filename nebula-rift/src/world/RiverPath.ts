import type * as THREE from 'three';
import { TAU } from '../core/math';
import type { RiverSample } from '../core/types';
import type { NoiseGenerator } from './NoiseGenerator';

/*
 * RIVER PATH: garis tengah berbentuk S dari harmonik bulat, jadi pasti menyambung.
 */
export class RiverPath {
  noise: NoiseGenerator;
  period: number;
  waves: { amp: number; k: number; phase: number; }[];
  _t = {} as RiverSample;

  constructor(noise: NoiseGenerator, period: number) {
    this.noise = noise;
    this.period = period;
    this.waves = [[80, 6, 0], [24, 11, 1.7], [60, 3, 0.6]].map(([amp, n, phase]) => ({ amp, k: n * TAU / period, phase }));
  }

  /** Titik tengah sungai: x, kemiringan dx/dz, cos arah, dan kelengkungan (positif = belok ke +X). */
  sample(z: number, out: RiverSample = {} as RiverSample) {
    let x = 0, slope = 0, bend = 0;
    for (const { amp, k, phase } of this.waves) {
      const s = Math.sin(z * k + phase), c = Math.cos(z * k + phase);
      x += amp * s; slope += amp * k * c; bend -= amp * k * k * s;
    }
    out.x = x; out.slope = slope;
    out.cos = 1 / Math.sqrt(1 + slope * slope);
    out.curve = bend * out.cos ** 3;
    return out;
  }

  halfWidth(z: number) { return 20.5 + 3 * this.noise.sample(0, z, 260, 40); }
  heading(z: number) { return Math.atan(this.sample(z, this._t).slope); }
  /** Maju sejauh `length` menyusuri sungai; mengembalikan z baru. */
  advance(z: number, length: number) { return z + length * this.sample(z, this._t).cos; }

  place(z: number, lat: number, y: number, out: THREE.Vector3) {
    const p = this.sample(z, this._t);
    return out.set(p.x + lat * p.cos, y, z - lat * p.slope * p.cos);
  }
}
