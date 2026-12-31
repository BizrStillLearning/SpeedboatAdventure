import * as THREE from 'three';
import type { Trailed } from '../core/types';
import type { EffectsManager } from './EffectsManager';

/*
 * MISSILE TRAIL SYSTEM: asap yang lahir tiap jarak tetap di sepanjang lintasan.
 */
export class MissileTrailSystem {
  fx: EffectsManager;
  point: THREE.Vector3;

  static SPACING = 1.15; // meter; selalu lebih kecil dari diameter asap, jadi jejak menyambung pada fps berapa pun

  constructor(fx: EffectsManager) { this.fx = fx; this.point = new THREE.Vector3(); }

  /** Isi ruas dari posisi frame lalu ke posisi sekarang. Setelah rudal kena, pemanggilan berhenti dan asap lama habis sendiri. */
  extend(missile: Trailed, dt: number, kind: 'burner' | 'energy') {
    const { fx, point } = this, { random, time } = fx, { from } = missile, to = missile.mesh.position, length = from.distanceTo(to);
    if (length < 1e-4) return;
    const enemy = kind === 'burner', step = MissileTrailSystem.SPACING / Math.max(fx.density, 0.6) * (enemy ? 0.75 : 2), dx = (to.x - from.x) / length, dz = (to.z - from.z) / length;
    for (; missile.next < length; missile.next += step) {
      const k = missile.next / length, at = time - dt * (1 - k);
      point.lerpVectors(from, to, k);
      point.x -= dx * 1.8; point.z -= dz * 1.8; // keluar dari ekor rudal
      missile.puffs++;
      if (enemy) { // asap tebal yang tertinggal di udara, dan api jingga di ekor
        fx.haze.spawn('trail', time, point, dx * 6 + random() - 0.5, random() - 0.3, dz * 6 + random() - 0.5, 1.5 + random() * 0.8, 0.7 + random() * 0.35, 1, at);
        fx.glow.spawn('burner', time, point, dx * 30, 0, dz * 30, 0.12, 1, 1, at);
        if (missile.puffs % 3 === 0) fx.glow.spawn('spark', time, point, dx * 10 + random() * 8 - 4, random() * 5 - 1, dz * 10 + random() * 8 - 4, 0.4, 0.06, 1, at);
      } else {
        fx.glow.spawn('plume', time, point, dx * 60, 0, dz * 60, 0.13, 0.8, 1, at);
        if (missile.puffs % 3 === 0) fx.glow.spawn('energy', time, point, dx * 40 + random() * 8 - 4, random() * 6 - 2, dz * 40 + random() * 8 - 4, 0.35, 0.07, 1, at);
      }
    }
    missile.next -= length;
    from.copy(to);
  }
}
