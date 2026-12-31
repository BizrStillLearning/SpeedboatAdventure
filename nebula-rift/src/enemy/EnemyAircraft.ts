import * as THREE from 'three';
import { COLOR } from '../core/config';
import { box, cylinder, part } from '../core/geometry';
import { clamp, damp, lerp, rand } from '../core/math';
import { Speedboat } from '../player/Speedboat';
import { EnemyUnit } from './EnemyUnit';
import type { Rules } from '../combat/difficulty';
import type { EnemyPlan, Triple } from '../core/types';
import type { MaterialLibrary } from '../world/MaterialLibrary';
import type { RiverPath } from '../world/RiverPath';

/** Pesawat tempur VTOL: terbang searah ngarai, berbalik menghadap pemain saat membidik. */
export class EnemyAircraft extends EnemyUnit {
  speed: number;
  facing: number;
  plan: EnemyPlan;

  static KIND = { name: 'Pesawat', health: 60, radius: 3.4, score: 100 };

  constructor(scene: THREE.Scene, materials: MaterialLibrary) { super(EnemyAircraft.KIND, EnemyAircraft.build(materials), scene); }

  /** Hidung ke +Z. */
  static build(materials: MaterialLibrary) {
    const { enemyHull: hull, enemyTrim: trim, enemyGlow: light, graphite } = COLOR, along: Triple = [Math.PI / 2, 0, 0];
    const plate = (points: number[][], depth: number) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: false }).rotateX(Math.PI / 2);
    const parts = [
      Speedboat.hullGeometry([[-2.6, 0.55, 0.42, -0.35], [-0.6, 0.8, 0.6, -0.5], [1.4, 0.5, 0.42, -0.32], [3.6, 0.04, 0.05, -0.08]], (x, y) => y < -0.05 ? 0x1e2227 : hull),
      part(new THREE.SphereGeometry(1, 16, 10).scale(0.34, 0.3, 0.95), graphite, [0, 0.48, 0.7])];
    const glow = [part(new THREE.SphereGeometry(0.2, 12, 8), light, [0, -0.18, 2.9]), part(box(0.5, 0.04, 0.06), light, [0, 0.36, 1.7])];
    for (const x of [-1, 1]) {
      const wing = plate([[0, 1.1], [x * 3.5, 2.1], [x * 3.6, 1.5], [x * 1.1, -1.5], [0, -1.7]], 0.13); // sayap menyapu ke depan
      parts.push(part(wing, hull, [x * 0.4, 0.12, 0]), part(cylinder(0.42, 0.5, 2.4, 14), trim, [x * 1.35, 0, -0.9], along),
        part(cylinder(0.36, 0.42, 0.4, 14), graphite, [x * 1.35, 0, -2.2], along), part(box(0.09, 1.25, 0.95), trim, [x * 0.75, 0.85, -2], [-0.4, 0, x * -0.45]),
        part(cylinder(0.08, 0.08, 1.4, 8), graphite, [x * 0.45, -0.42, 1.7], along), part(cylinder(0.13, 0.13, 1.5, 8), graphite, [x * 2.5, -0.22, 0.9], along));
      glow.push(part(cylinder(0.31, 0.31, 0.05, 14), light, [x * 1.35, 0, -2.41], along), part(box(0.05, 0.05, 0.6), light, [x * 3.95, 0.07, 1.8]));
    }
    const [body, lamps] = EnemyUnit.assemble(parts, glow, materials), group = new THREE.Group().add(body, lamps);
    group.scale.setScalar(1.55);
    return { group, glow: lamps };
  }

  deploy(rules: Rules, boat: Speedboat, path: RiverPath, slot: number) {
    this.spawn(rules);
    this.slot = slot; this.z = path.advance(boat.z, rand(300, 360)); this.lat = rand(-8, 8); this.y = 26; this.speed = boat.speed; this.facing = 0; this.dodge = 0;
    this.plan = slot % 2 ? 'missile' : 'gun';
    path.place(this.z, this.lat, this.y, this.position);
  }

  move(dt: number, time: number, boat: Speedboat, path: RiverPath) {
    const { state, rules } = this, evading = state === 'evade', gap = this.z - boat.z;
    const hold = (this.plan === 'missile' ? 200 : 62) + (this.slot % 3) * 15 + (state === 'patrol' ? Math.sin(this.age * 0.5 + this.phase) * 14 : 0);
    this.speed = damp(this.speed, boat.speed + clamp((hold - gap) * 0.8, -40, 34 * rules.speed), 3, dt);
    this.z = path.advance(this.z, this.speed * dt);
    // Menghindar: satu gerakan tajam ke samping dan naik atau turun. Membidik: gerak menyamping mengecil.
    const weave = state === 'aim' || state === 'attack' ? 0.45 : 1, limit = path.halfWidth(this.z) - 2, before = this.lat;
    const lat = evading ? this.dodge * limit : Math.sin(this.age * 0.8 * rules.speed + this.phase) * 11 * weave + ((this.slot % 3) - 1) * 4;
    const y = (evading ? 13 : 8.5 + (this.slot % 2) * 3) + Math.sin(time * 1.9 + this.phase) * 1.1;
    this.lat += clamp((lat - this.lat) * 3, -1, 1) * Math.min(Math.abs(lat - this.lat) * 3, evading ? 30 : 13) * dt;
    this.y = damp(this.y, y, evading ? 2.6 : 1.4, dt);
    this.velocity.copy(this.position);
    path.place(this.z, this.lat, this.y, this.position);
    this.velocity.subVectors(this.position, this.velocity).divideScalar(Math.max(dt, 1e-4));
    this.facing = damp(this.facing, ['detect', 'aim', 'attack'].includes(state) ? 1 : 0, 4.5, dt);
    const roll = clamp((before - this.lat) / Math.max(dt, 1e-4) * 0.045, -1, 1);
    this.group.position.copy(this.position);
    this.group.rotation.set(lerp(0.08, 0.16, this.facing), path.heading(this.z) + this.facing * Math.PI, lerp(roll, -roll, this.facing) + Math.sin(this.numb * 40) * this.numb * 0.5);
  }

  muzzle(side: number) { return { z: this.z - 5 * this.facing, lat: this.lat + side * 1.2, y: this.y - 0.6 }; }
}
