import * as THREE from 'three';
import { CollisionSystem } from '../combat/CollisionSystem';
import { COLOR, COMBAT } from '../core/config';
import { box, cylinder, merge, part } from '../core/geometry';
import { clamp, rand } from '../core/math';
import { MissileGuidanceSystem } from './MissileGuidanceSystem';
import type { Rules } from '../combat/difficulty';
import type { Game } from '../core/Game';
import type { Bullet, Missile, RiverPoint, Triple } from '../core/types';
import type { MaterialLibrary } from '../world/MaterialLibrary';

/** Yang dibutuhkan sistem senjata dari penembaknya. */
export interface Attacker { rules: Rules; velocity: THREE.Vector3; muzzle(side: number): RiverPoint }

/** Rudal dan peluru musuh. */
export class EnemyWeaponSystem {
  game: Game;

  guidance: MissileGuidanceSystem;
  missiles: Missile[];
  bullets: Bullet[];
  tracers: THREE.InstancedMesh<THREE.CapsuleGeometry, THREE.MeshBasicMaterial, THREE.Object3DEventMap>;
  o: THREE.Object3D<THREE.Object3DEventMap>;
  v: THREE.Vector3;
  wait: number;
  launched: number;
  decoyed: number;
  dodged: number;

  constructor(game: Game, scene: THREE.Scene, materials: MaterialLibrary) {
    this.game = game;
    this.guidance = new MissileGuidanceSystem();
    const { enemyTrim: trim, enemyGlow: light } = COLOR, along: Triple = [Math.PI / 2, 0, 0], tail: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 4; k++) tail.push(part(box(0.05, 0.62, 0.55), trim, [Math.sin(k * Math.PI / 2) * 0.3, Math.cos(k * Math.PI / 2) * 0.3, -1.05], [0, 0, -k * Math.PI / 2]));
    const body = merge([part(cylinder(0.19, 0.19, 2.2, 12), 0x8d949a, [0, 0, 0], along), part(new THREE.ConeGeometry(0.19, 0.6, 12), trim, [0, 0, 1.4], along), part(cylinder(0.2, 0.2, 0.2, 12), trim, [0, 0, 0.6], along), ...tail]);
    const flame = merge([part(cylinder(0.16, 0.1, 0.1, 10), light, [0, 0, -1.15], along)]);
    this.missiles = Array.from({ length: 8 }, () => {
      const mesh = new THREE.Group().add(new THREE.Mesh(body, materials.enemy), new THREE.Mesh(flame, materials.glow));
      mesh.rotation.order = 'YXZ'; mesh.scale.setScalar(1.5);
      scene.add(mesh);
      return { mesh, from: new THREE.Vector3(), dir: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, z: 0, lat: 0, y: 0, next: 0, puffs: 0, speed: 0, turn: 0, rate: 0, distance: null, decoy: null, blind: false, counted: false };
    });
    this.bullets = Array.from({ length: 60 }, () => ({ life: 0, z: 0, lat: 0, y: 0, vz: 0, vlat: 0, vy: 0, near: false }));
    this.tracers = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.09, 2.4, 2, 6).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffa040).multiplyScalar(6), fog: false }), this.bullets.length);
    this.tracers.frustumCulled = false;
    this.tracers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(this.tracers);
    this.o = new THREE.Object3D(); this.o.rotation.order = 'YXZ'; this.v = new THREE.Vector3();
    this.reset();
  }

  reset() {
    for (const m of this.missiles) { m.life = 0; m.mesh.visible = false; m.decoy = null; }
    for (const b of this.bullets) b.life = 0;
    this.tracers.count = 0; this.tracers.visible = false; this.wait = 0; this.launched = 0; this.decoyed = 0; this.dodged = 0;
  }

  /** Rudal yang masih memburu kapal. */
  threats() { return this.missiles.filter(m => m.life > 0 && !m.decoy && !m.blind); }

  mayLaunch() { return this.wait <= 0 && this.threats().length < this.game.waves.rules.missiles; }

  launch(e: Attacker, side: number) {
    const { boat, path, effects, waves } = this.game, m = this.missiles.find(m => m.life <= 0), { rules } = e;
    if (!m) return;
    Object.assign(m, e.muzzle(side), { life: COMBAT.missile.life, speed: rules.missileSpeed, turn: rules.missileTurn, decoy: null, blind: false, counted: false, distance: null, next: 0, puffs: 0 });
    // Keluar sedikit ke atas dan ke samping, lalu melengkung ke arah kapal.
    this.v.set(boat.lat - m.lat, 1 - m.y, boat.z - m.z).normalize();
    m.dir.copy(this.v).add(this.v.set(side * 0.16, 0.2, 0)).normalize();
    m.spin.set(0, 0, 0);
    path.place(m.z, m.lat, m.y, m.from); m.mesh.position.copy(m.from);
    this.wait = waves.rules.launchGap; this.launched++;
    effects.muzzle(m.from, e.velocity, 'burner', 'spark');
    effects.signal('launch', m);
  }

  shoot(e: Attacker, side: number) {
    const { boat, path, effects } = this.game, b = this.bullets.find(b => b.life <= 0), at = e.muzzle(side), { spread } = e.rules;
    if (!b) return;
    const speed = COMBAT.bulletSpeed, time = Math.hypot(boat.z - at.z, boat.lat - at.lat) / (speed + boat.speed), lat = boat.lat + boat.latSpeed * time + rand(-spread, spread), y = boat.position.y + 0.8 + rand(-spread, spread) * 0.5;
    Object.assign(b, at, { life: 1.6, vz: -speed, vlat: (lat - at.lat) / time, vy: (y - at.y) / time, near: false });
    effects.muzzle(path.place(at.z, at.lat, at.y, this.v), e.velocity, 'burner', null);
    effects.signal('gun', this.v);
  }

  update(dt: number) {
    this.wait -= dt;
    for (const m of this.missiles) { m.mesh.visible = m.life > 0; if (m.life > 0) this.fly(m, dt); }
    let n = 0;
    for (const b of this.bullets) if (b.life > 0) this.trace(b, dt) && this.draw(b, n++);
    this.tracers.count = n; this.tracers.visible = n > 0;
    if (n) this.tracers.instanceMatrix.needsUpdate = true;
  }

  fly(m: Missile, dt: number) {
    const { boat, path, effects, flares, world } = this.game, { mesh, dir } = m, before = { z: m.z, lat: m.lat, y: m.y }, target = m.blind ? null : this.guidance.choose(m, boat, flares.flares);
    m.life -= dt;
    if (m.decoy && !m.counted) { m.counted = true; this.decoyed++; this.game.onDecoy(); } else if (!m.decoy) m.counted = false;
    m.rate = this.guidance.steer(m, target, dt);
    const step = m.speed * dt;
    m.z = path.advance(m.z, dir.z * step); m.lat += dir.x * step; m.y += dir.y * step;
    path.place(m.z, m.lat, m.y, mesh.position);
    mesh.rotation.set(-Math.asin(clamp(dir.y, -1, 1)), path.heading(m.z) + Math.atan2(dir.x, dir.z), m.life * 5);
    effects.trails.extend(m, dt, 'burner');
    const distance = Math.hypot(m.z - boat.z, m.lat - boat.lat, m.y - boat.position.y - 0.7);
    m.distance = distance;
    if (boat.alive && CollisionSystem.swept(before, m, boat, boat.previous, COMBAT.missile.radius)) { this.explode(m, 0.7); this.game.hurt('missile', mesh.position); return; }
    if (m.decoy && Math.hypot(m.z - m.decoy.z, m.lat - m.decoy.lat, m.y - m.decoy.y) < 5) { m.decoy.life = Math.min(m.decoy.life, 0.1); this.explode(m, 0.8); return; }
    if (!m.blind && !m.decoy && m.z < boat.z - 7) { m.blind = true; m.life = Math.min(m.life, 0.45); this.dodged++; } // sudah terlewat: laju beloknya tidak cukup untuk kembali
    const { x, z } = mesh.position;
    if (m.y < 0.3 && Math.abs(m.lat) < path.halfWidth(m.z)) { effects.water.impact(mesh.position, effects.v2.set(0, 0, 0), 0.8); this.explode(m, 0.5); }
    else if (m.life <= 0 || (Math.abs(m.lat) > path.halfWidth(m.z) && world.terrain.height(x, z) > m.y)) this.explode(m, 0.7);
  }

  explode(m: Missile, scale: number) {
    m.life = 0; m.mesh.visible = false; m.decoy = null; m.counted = false;
    this.game.effects.explosions.burst(m.mesh.position, this.v.set(0, 0, 0), scale);
  }

  trace(b: Bullet, dt: number) {
    const { boat, effects, path } = this.game, before = { z: b.z, lat: b.lat, y: b.y };
    b.life -= dt;
    b.z += b.vz * dt; b.lat += b.vlat * dt; b.y += b.vy * dt;
    if (boat.alive && CollisionSystem.swept(before, b, boat, boat.previous, COMBAT.bulletRadius)) {
      b.life = 0;
      effects.sparks(path.place(b.z, b.lat, b.y, this.v), boat.velocity, 'spark', 7);
      this.game.hurt('bullet', this.v);
    } else if (!b.near && b.z < boat.z) { b.near = true; if (Math.abs(b.lat - boat.lat) < 9) effects.signal('whiz', path.place(b.z, b.lat, b.y, this.v)); }
    if (b.y < 0.1) { b.life = 0; effects.spatter(path.place(b.z, b.lat, 0.1, this.v)); }
    return b.life > 0;
  }

  draw(b: Bullet, index: number) {
    const { o } = this, { path } = this.game;
    path.place(b.z, b.lat, b.y, o.position);
    o.rotation.set(-Math.atan2(b.vy, Math.abs(b.vz)), path.heading(b.z) + Math.atan2(b.vlat, b.vz), 0);
    o.updateMatrix();
    this.tracers.setMatrixAt(index, o.matrix);
  }

  shift(dz: number) { for (const m of this.missiles) { m.z += dz; m.from.z += dz; m.mesh.position.z += dz; } for (const b of this.bullets) b.z += dz; }
}
