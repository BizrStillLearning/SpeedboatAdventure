import * as THREE from 'three';
import { COLOR } from '../core/config';
import { box, cylinder, part } from '../core/geometry';
import { TAU, clamp, mod, rand } from '../core/math';
import { EnemyUnit } from './EnemyUnit';
import type { Triple, Valley } from '../core/types';
import type { Rules } from '../combat/difficulty';
import type { Speedboat } from '../player/Speedboat';
import type { MaterialLibrary } from '../world/MaterialLibrary';
import type { RiverPath } from '../world/RiverPath';
import type { TerrainGenerator } from '../world/TerrainGenerator';

/** Tank di tepian: tempatnya dicari di terrain, badan mengikuti kemiringan tanah, turret berputar terbatas. */
export class EnemyTank extends EnemyUnit {
  ground: number;

  up: THREE.Vector3;
  v: THREE.Vector3;
  base: number;
  aimError: number;

  static KIND = { name: 'Tank', health: 50, radius: 4, score: 150 };

  constructor(scene: THREE.Scene, materials: MaterialLibrary) { super(EnemyTank.KIND, EnemyTank.build(materials), scene); this.up = new THREE.Vector3(); this.v = new THREE.Vector3(); }

  static build(materials: MaterialLibrary) {
    const { enemyHull: hull, enemyTrim: trim, enemyGlow: light, graphite } = COLOR, along: Triple = [Math.PI / 2, 0, 0];
    const parts = [part(box(2.3, 0.75, 4.2), hull, [0, 1.05, 0]), part(box(2, 0.5, 1.2), hull, [0, 0.95, 2.3], [0.5, 0, 0]), part(box(1.9, 0.3, 1.1), trim, [0, 1.5, -1.5])], glow = [];
    for (const x of [-1, 1]) {
      parts.push(part(box(0.75, 0.95, 5), graphite, [x * 1.45, 0.55, 0]), part(box(0.95, 0.12, 5.1), trim, [x * 1.45, 1.1, 0]));
      for (let k = -2; k <= 2; k++) parts.push(part(cylinder(0.36, 0.36, 0.12, 12), 0x4a5158, [x * 1.86, 0.45, k * 0.95], [0, 0, Math.PI / 2]));
      glow.push(part(box(0.25, 0.09, 0.05), light, [x * 0.8, 1.2, 2.45]));
    }
    const top = [part(cylinder(0.95, 1.2, 0.7, 8), hull, [0, 0.35, 0]), part(cylinder(0.13, 0.17, 2.6, 10), graphite, [0, 0.4, 2], along)], lamps = [part(box(0.5, 0.12, 0.05), light, [0, 0.45, 1.08])];
    for (const x of [-1, 1]) { // dua tabung peluncur
      top.push(part(box(0.7, 0.65, 2), trim, [x * 1.25, 0.65, -0.1], [-0.3, 0, 0]));
      lamps.push(part(cylinder(0.2, 0.2, 0.04, 12), light, [x * 1.25, 0.95, 0.88], [Math.PI / 2 - 0.3, 0, 0]));
    }
    const [body, lights] = EnemyUnit.assemble(parts, glow, materials), turret = new THREE.Group().add(...EnemyUnit.assemble(top, lamps, materials));
    turret.position.y = 1.42;
    const group = new THREE.Group().add(body, lights, turret);
    group.scale.setScalar(1.45);
    return { group, glow: lights, turret };
  }

  deploy(rules: Rules, boat: Speedboat, path: RiverPath, slot: number, terrain: TerrainGenerator) { this.spawn(rules); this.slot = slot; this.settle(boat, path, terrain); }

  /** Titik paling lapang dan rata di depan pemain; kedua sisi sungai diperiksa. */
  settle(boat: Speedboat, path: RiverPath, terrain: TerrainGenerator) {
    const start = path.advance(boat.z, rand(330, 400) + this.slot * 45), v = {} as Valley, p = this.v, height = (z: number, lat: number) => { path.place(z, lat, 0, p); return terrain.height(p.x, p.z); };
    let best = -Infinity;
    for (let i = 0; i < 26; i++) for (const side of [-1, 1]) {
      const z = start + i * 7, half = path.halfWidth(z);
      path.place(z, side * (half + 12), 0, p);
      terrain.valley(p.x, p.z, v);
      const lat = side * (half + clamp(v.beach * 0.6, 4.5, 11)), y = height(z, lat), bump = Math.max(...[[-3, 0], [3, 0], [0, -2.5], [0, 2.5]].map(([a, b]) => Math.abs(height(z + a, lat + b) - y)));
      const score = Math.min(v.beach, 14) - v.steep * 6 - bump * 5 - i * 0.05 - (y < 0.4 ? 20 : 0);
      if (score > best) { best = score; this.z = z; this.lat = lat; this.y = y; }
    }
    // Alas mengikuti bidang tanah di bawah kedua rantai.
    const { z, lat } = this, slopeZ = (height(z + 3, lat) - height(z - 3, lat)) / 6, slopeLat = (height(z, lat + 2.4) - height(z, lat - 2.4)) / 4.8, h = path.heading(z);
    this.up.set(-slopeZ * Math.sin(h) - slopeLat * Math.cos(h), 1, -slopeZ * Math.cos(h) + slopeLat * Math.sin(h)).normalize();
    this.ground = this.y; this.y += 2.4; // y = titik bidik, bukan rantai
    path.place(z, lat, this.ground, this.group.position);
    this.group.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this.up).multiply(new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, h + Math.PI - Math.sign(lat) * 0.5));
    this.base = h + Math.PI - Math.sign(lat) * 0.5;
    this.model.turret!.rotation.y = 0; this.model.turret!.visible = true; this.aimError = Math.PI;
    path.place(z, lat, this.y, this.position);
    this.velocity.set(0, 0, 0);
    this.enter('idle'); this.cooldown = rand(0, 0.5);
  }

  move(dt: number, time: number, boat: Speedboat) {
    const turret = this.model.turret!, aiming = this.state !== 'idle', wanted = aiming ? Math.atan2(boat.position.x - this.position.x, boat.position.z - this.position.z) - this.base : Math.sin(this.age * 0.6) * 0.6;
    const error = mod(wanted - turret.rotation.y + Math.PI, TAU) - Math.PI;
    turret.rotation.y += clamp(error, -1.5 * dt, 1.5 * dt);
    this.aimError = aiming ? Math.abs(error) : Math.PI;
  }

  muzzle(side: number) { return { z: this.z - 2, lat: this.lat + side * 1.8, y: this.y + 1.8 }; }
}
