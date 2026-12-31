import type * as THREE from 'three';
import { CONFIG } from '../core/config';
import { TAU, clamp, mod } from '../core/math';
import type { Speedboat } from '../player/Speedboat';
import type { Range } from '../core/types';
import type { EffectsManager } from './EffectsManager';
import type { ParticleKind } from './particles';

/*
 * WATER IMPACT SYSTEM: cipratan, tetesan, dan buih yang digambar shader air.
 */
export class WaterImpactSystem {
  fx: EffectsManager;
  impacts: THREE.Vector4[];
  count: number;
  debt = 0;

  constructor(fx: EffectsManager, impacts: THREE.Vector4[]) { this.fx = fx; this.impacts = impacts; this.count = 0; }

  clear() { for (const i of this.impacts) i.set(0, 0, -100, 0); this.count = 0; }

  impact(pos: THREE.Vector3, vel: THREE.Vector3, strength: number = 1) {
    const { fx } = this, { random, time, haze } = fx, r = (a: number, b: number) => a + random() * (b - a), p = fx.v.copy(pos).setY(0.2);
    const ring = (kind: ParticleKind, count: number, out: Range, up: Range, life: Range, size: Range, inherit: number) => {
      for (let n = fx.count(count, pos); n > 0; n--) {
        const a = random() * TAU, v = r(...out) * strength;
        haze.spawn(kind, time, p, vel.x * inherit + Math.cos(a) * v, r(...up) * strength, vel.z * inherit + Math.sin(a) * v, r(...life), r(...size), 1, time + random() * 0.06);
      }
    };
    ring('splash', 34, [4, 10], [7, 14], [0.7, 1.25], [0.5, 1.1], 0.35);  // mahkota
    ring('splash', 16, [0, 2.5], [9, 19], [0.9, 1.5], [0.6, 1.2], 0.35);   // kolom tengah
    ring('droplet', 90, [4, 17], [7, 21], [0.9, 2], [0.08, 0.24], 0.4);
    ring('mist', 9, [2, 6], [1, 3], [1.4, 2.6], [1.6, 2.6], 0.3);
    fx.signal('impact', { position: p, strength });
    this.impacts[this.count++ % this.impacts.length].set(p.x, mod(p.z, CONFIG.period), time, strength);
  }

  /** Percikan lambung kiri-kanan dan semburan di belakang mesin. */
  hull(dt: number, boat: Speedboat) {
    const { fx } = this, { random, path, time, haze, v } = fx, r = (a: number, b: number) => a + random() * (b - a), p = path.sample(boat.z), fz = p.cos, dx = p.slope * p.cos;
    for (let n = fx.meter(this, dt * boat.speed * 1.9 * fx.density); n > 0; n--) {
      const side = random() < 0.5 ? -1 : 1, along = random() * boat.speed * dt, lean = 1 + clamp(-side * boat.bank * 2, -0.6, 1.3), stern = random() < 0.45, drop = random() < 0.55;
      const out = side * (stern ? r(0, 3) : r(3, 8) * lean), carry = boat.speed * r(0.55, 0.8), up = stern ? r(3, 7) : r(2, 5.5) * lean;
      path.place(path.advance(boat.z, (stern ? -5.6 : r(-1, 2)) - along), boat.lat + side * (stern ? r(0.6, 2) : 1.35), 0.2, v);
      haze.spawn(drop ? 'droplet' : 'spray', time, v, dx * carry + fz * out, up * (drop ? 1.4 : 1), fz * carry - dx * out, r(0.35, 0.7), drop ? r(0.04, 0.1) : r(0.15, 0.4));
    }
  }
}
