import * as THREE from 'three';
import { COMBAT } from '../core/config';
import { clamp } from '../core/math';
import { FlareSystem } from '../player/FlareSystem';
import { Speedboat } from '../player/Speedboat';
import type { Flare, Missile } from '../core/types';

/** Mengarahkan rudal: memilih target menurut panas, jarak, dan sudut, lalu berbelok dengan laju terbatas. */
export class MissileGuidanceSystem {
  want: THREE.Vector3;
  axis: THREE.Vector3;
  aim: THREE.Vector3;

  constructor() { this.want = new THREE.Vector3(); this.axis = new THREE.Vector3(); this.aim = new THREE.Vector3(); }

  /** Daya tarik sebuah sumber panas bagi pencari rudal; 0 di luar jangkauan atau di luar sudut pandang. */
  attraction(m: Missile, target: Speedboat | Flare, heat: number) {
    const { range, cone } = COMBAT.missile, { aim } = this.point(target, 0), dx = aim.x - m.lat, dy = aim.y - m.y, dz = aim.z - m.z, distance = Math.hypot(dx, dy, dz);
    if (distance > range) return 0;
    const angle = Math.acos(clamp((dx * m.dir.x + dy * m.dir.y + dz * m.dir.z) / distance, -1, 1));
    return angle > cone ? 0 : heat * (1 - 0.6 * angle / cone) / (1 + (distance / 60) ** 2);
  }

  /** Titik (lat, y, z) target setelah `ahead` detik. */
  point(target: Speedboat | Flare, ahead: number) {
    if (target instanceof Speedboat) this.aim.set(target.lat + target.latSpeed * ahead, 1.1, target.z + target.speed * ahead);
    else this.aim.set(target.lat + target.vlat * ahead, target.y, target.z + target.vz * ahead);
    return this;
  }

  choose(m: Missile, boat: Speedboat, flares: Flare[]) {
    const { heat } = COMBAT.flare, distance = Math.hypot(boat.lat - m.lat, boat.z - m.z);
    if (m.decoy) { if (m.decoy.life > 0) return m.decoy; m.decoy = null; m.blind = true; return null; } // umpan padam: tidak mengunci lagi
    if (distance < COMBAT.missile.commit) return boat; // terlalu dekat untuk berbelok ke umpan
    let best: Speedboat | Flare = boat, score = this.attraction(m, boat, 1) * 1.25; // kunci lama sedikit diutamakan
    if (score) for (const f of flares) {
      if (f.life <= 0) continue;
      const s = this.attraction(m, f, heat * FlareSystem.heat(f));
      if (s > score) { best = f; score = s; }
    }
    if (!(best instanceof Speedboat)) m.decoy = best;
    return best;
  }

  steer(m: Missile, target: Speedboat | Flare | null, dt: number) {
    const { dir, spin } = m, { want, axis } = this;
    if (target) {
      const { aim } = this.point(target, 0), closing = m.speed + (target instanceof Speedboat ? target.speed : target.vz), ahead = clamp(Math.hypot(aim.x - m.lat, aim.z - m.z) / closing, 0, 2) * 0.85;
      this.point(target, ahead);
      want.set(aim.x - m.lat, aim.y - m.y, aim.z - m.z).normalize();
      const angle = dir.angleTo(want);
      axis.crossVectors(dir, want);
      if (axis.lengthSq() < 1e-10) axis.set(0, 0, 0); else axis.normalize().multiplyScalar(Math.min(angle * 5, m.turn));
    } else axis.set(0, 0, 0);
    spin.lerp(axis, 1 - Math.exp(-dt / COMBAT.missile.lag)); // sirip butuh waktu: laju belok pun tidak berubah seketika
    const rate = Math.min(spin.length(), m.turn);
    if (rate > 1e-5) dir.applyAxisAngle(axis.copy(spin).normalize(), rate * dt).normalize();
    return rate;
  }
}
