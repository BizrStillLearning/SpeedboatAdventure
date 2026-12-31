import * as THREE from 'three';
import { COLOR, COMBAT, CONFIG } from '../core/config';
import { REFLECTED, additive } from '../core/geometry';
import { clamp, damp } from '../core/math';
import { ObjectMaskPass } from '../rendering/ObjectMaskPass';
import type { Game } from '../core/Game';
import type { Enemy, Shot } from '../core/types';

/** Kunci otomatis: deteksi, tahan sebentar, lalu tembak bergantian dari dua laras. */
export class PlayerWeaponSystem {
  game: Game;

  shots: Shot[];
  light: THREE.PointLight;
  target: Enemy | null;
  locked: boolean;
  hold: number;
  reload: number;
  scan: number;
  side: number;

  constructor(game: Game, scene: THREE.Scene) {
    this.game = game;
    const capsule = (r: number, l: number) => new THREE.CapsuleGeometry(r, l, 3, 8).rotateX(Math.PI / 2), core = capsule(0.12, 2.6), halo = capsule(0.3, 2.8);
    const white = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xcafcff).multiplyScalar(6), fog: false }), cyan = additive(0x10c8e0, 0.75, 3);
    ObjectMaskPass.protect(white);
    this.shots = Array.from({ length: 12 }, () => {
      const mesh = new THREE.Mesh(core, white).add(new THREE.Mesh(halo, cyan));
      scene.add(mesh);
      return { mesh, from: new THREE.Vector3(), life: 0, next: 0, puffs: 0, z: 0, lat: 0, y: 0, vlat: 0, vy: 0, target: null };
    });
    this.light = new THREE.PointLight(COLOR.engine, 0, 22, 1.6);
    this.light.layers.enable(REFLECTED);
    this.light.visible = CONFIG.graphics.pointLights;
    scene.add(this.light);
    this.reset();
  }

  reset() {
    this.target = null; this.locked = false; this.hold = 0; this.reload = 0; this.scan = 0; this.side = 1; this.light.intensity = 0;
    for (const s of this.shots) { s.life = 0; s.target = null; s.mesh.visible = false; }
  }

  /** Sudut dari hidung kapal ke musuh, atau Infinity bila tidak memenuhi syarat. */
  bearing(e: Enemy) {
    const { boat } = this.game, dz = e.z - boat.z, { range, cone } = COMBAT.weapon;
    if (!e.alive || dz < 8 || dz > range) return Infinity;
    const angle = Math.hypot(Math.atan2(e.lat - boat.lat, dz) - boat.yaw * 0.5, Math.atan2(e.y - boat.position.y, dz));
    return angle < cone ? angle : Infinity;
  }

  /** Target terbaik: paling dekat ke garis bidik; target sekarang sedikit diutamakan supaya kunci tidak berpindah-pindah. */
  acquire() {
    const { enemies, boat } = this.game;
    let best: Enemy | null = null, score = Infinity;
    for (const e of enemies.units) {
      const s = this.bearing(e) * 60 + (e.z - boat.z) * 0.12 - (e === this.target ? 6 : 0);
      if (s < score && enemies.visible(boat.position, e.position)) { best = e; score = s; }
    }
    return best;
  }

  /** Laju menyamping dan naik yang dibutuhkan untuk bertemu target. */
  course(s: Shot) {
    const target = s.target!, time = Math.max(0.02, (target.z - s.z) / (COMBAT.weapon.speed + this.game.boat.speed - ('speed' in target ? target.speed : 0)));
    return [(target.lat - s.lat) / time, (target.y - s.y) / time] as const;
  }

  fire() {
    const { boat, path, effects } = this.game, s = this.shots.find(s => s.life <= 0);
    if (!s) return;
    this.side *= -1;
    Object.assign(s, boat.muzzle(this.side), { target: this.target, life: 1.5, next: 0, puffs: 0 });
    [s.vlat, s.vy] = this.course(s);
    path.place(s.z, s.lat, s.y, s.from);
    s.mesh.position.copy(s.from);
    effects.muzzle(s.from, boat.velocity, 'plume', 'energy');
    this.light.position.copy(boat.position).y += 1.5;
    this.light.intensity = 60;
    effects.signal('fire');
  }

  update(dt: number, active: boolean) {
    const { boat, path, effects, enemies } = this.game, { lockTime, reload, speed, turn, damage } = COMBAT.weapon;
    this.reload -= dt;
    if ((this.scan -= dt) <= 0 || (this.target && this.bearing(this.target) === Infinity)) {
      this.scan = 0.12;
      const found = active ? this.acquire() : null;
      if (found !== this.target) { this.target = found; this.hold = 0; this.locked = false; if (found) effects.signal('detect'); }
    }
    if (this.target) {
      this.hold += dt;
      if (!this.locked && this.hold >= lockTime) { this.locked = true; effects.signal('lock'); }
      if (this.locked && this.reload <= 0) { this.fire(); this.reload = reload; }
    }
    for (const s of this.shots) {
      s.mesh.visible = s.life > 0;
      if (s.life <= 0) continue;
      s.life -= dt;
      const nextZ = path.advance(s.z, (boat.speed + speed) * dt);
      if (s.target?.alive && s.target.z > s.z) { // mengarah ke target, tetapi percepatan menyampingnya terbatas: musuh yang menghindar bisa lolos
        const [lat, y] = this.course(s), limit = turn * dt;
        s.vlat += clamp(lat - s.vlat, -limit, limit); s.vy += clamp(y - s.vy, -limit, limit);
      } else s.target = null;
      s.lat += s.vlat * dt; s.y += s.vy * dt;
      const hit = enemies.collide(s, nextZ);
      s.z = nextZ;
      path.place(s.z, s.lat, s.y, s.mesh.position);
      s.mesh.rotation.y = path.heading(s.z);
      effects.trails.extend(s, dt, 'energy');
      if (hit) { s.life = 0; s.mesh.visible = false; effects.sparks(s.mesh.position, hit.velocity, 'energy', 14); enemies.damage(hit, damage); }
    }
    this.light.intensity = damp(this.light.intensity, 0, 16, dt);
  }

  shift(dz: number) { for (const s of this.shots) { s.z += dz; s.from.z += dz; } this.light.position.z += dz; }
}
