import type * as THREE from 'three';
import { damp, lerp } from '../core/math';
import { WaterSystem } from '../world/WaterSystem';
import { EnemyAI } from './EnemyAI';
import { EnemyAircraft } from './EnemyAircraft';
import { EnemyTank } from './EnemyTank';
import type { Rules } from '../combat/difficulty';
import type { Game } from '../core/Game';
import type { Enemy, EnemyType, RiverPoint } from '../core/types';
import type { MaterialLibrary } from '../world/MaterialLibrary';

export class EnemyManager {
  game: Game;

  ai: EnemyAI;
  aircraft: EnemyAircraft[];
  tanks: EnemyTank[];
  units: Enemy[];
  destroyed: number;

  constructor(game: Game, scene: THREE.Scene, materials: MaterialLibrary) {
    this.game = game;
    this.ai = new EnemyAI(game);
    this.aircraft = Array.from({ length: 6 }, () => new EnemyAircraft(scene, materials));
    this.tanks = Array.from({ length: 4 }, () => new EnemyTank(scene, materials));
    this.units = [...this.aircraft, ...this.tanks];
    this.reset();
  }

  reset() { this.destroyed = 0; for (const e of this.units) e.retire(); }

  get alive() { return this.units.filter(e => e.alive).length; }

  /** false = semua unit jenis ini masih dipakai (hidup atau bangkai). */
  spawn(type: EnemyType, rules: Rules) {
    const { boat, path, world } = this.game, list: Enemy[] = this[type], slot = list.findIndex(e => !e.alive && !e.wreck);
    if (slot < 0) return false;
    list[slot].deploy(rules, boat, path, slot, world.terrain);
    return true;
  }

  /** Garis pandang antara dua titik dunia tidak terhalang terrain. */
  visible(a: THREE.Vector3, b: THREE.Vector3) {
    const { terrain } = this.game.world;
    for (let i = 1; i < 8; i++) {
      const t = i / 8;
      if (terrain.height(lerp(a.x, b.x, t), lerp(a.z, b.z, t)) > lerp(a.y, b.y, t) + 0.8) return false;
    }
    return true;
  }

  update(dt: number, time: number, armed: boolean) {
    const { boat, path, world } = this.game;
    for (const e of this.units) {
      if (e.wreck) this.decay(e, dt, time);
      if (!e.alive) continue;
      if (e instanceof EnemyTank && e.z < boat.z - 22) { e.settle(boat, path, world.terrain); continue; } // terlewat: muncul lagi di depan dengan sisa darahnya
      this.ai.update(e, dt, armed);
      e.move(dt, time, boat, path);
    }
  }

  /** Proyektil bergerak dari z lama ke z baru; kena bila melewati musuh dalam radiusnya. */
  collide(p: RiverPoint, nextZ: number) { return this.units.find(e => e.alive && nextZ >= e.z - 2 && p.z <= e.z + 2 && Math.hypot(p.lat - e.lat, p.y - e.y) < e.kind.radius); }

  damage(e: Enemy, amount: number) {
    const { effects } = this.game;
    e.health -= amount; e.numb = 0.25;
    if (e.health <= 0) { this.destroy(e); return; }
    effects.signal('hit', e.position);
    if (e.stagger <= 0 && e.state !== 'attack' && e.state !== 'evade') { e.stagger = 1.8; e.enter('damage'); }
  }

  destroy(e: Enemy) {
    const { effects } = this.game;
    e.alive = false; e.enter('destroyed');
    e.wreck = 1; // pesawat: 1 = jatuh terbakar, 2 = tenggelam. Tank: 1 = terbakar di tempat
    e.fall = 5; e.tumble = e.slot % 2 ? 1 : -1; e.model.glow.visible = false;
    if (e.model.turret) e.model.turret.visible = false;
    this.destroyed++;
    effects.explosions.burst(e.position, e.velocity, 1);
    this.game.onKill(e);
  }

  decay(e: Enemy, dt: number, time: number) {
    const { boat, path, effects } = this.game;
    if (e instanceof EnemyTank) {
      effects.explosions.burn(e, dt * 0.5);
      if (e.z < boat.z - 25) e.retire();
      return;
    }
    const sinking = e.wreck === 2, { rotation } = e.group, slow = sinking ? 2.5 : 0.7;
    e.fall = sinking ? damp(e.fall, e.z - boat.z < 45 ? -16 : -4.5, 5, dt) : e.fall - 24 * dt;
    e.speed = damp(e.speed, 0, slow, dt);
    e.z = path.advance(e.z, e.speed * dt);
    e.y += e.fall * dt;
    path.place(e.z, e.lat, e.y, e.position);
    e.velocity.set(Math.sin(path.heading(e.z)) * e.speed, e.fall, Math.cos(path.heading(e.z)) * e.speed);
    e.group.position.copy(e.position);
    rotation.x += dt * (sinking ? 0.25 : 1.3); rotation.z += dt * e.tumble * (sinking ? 0.3 : 2.4);
    if (!sinking) {
      effects.explosions.burn(e, dt);
      if (e.fall < 0 && e.y <= WaterSystem.height(e.position.x, e.position.z, time) + 0.4) { e.wreck = 2; e.fall = -2; effects.water.impact(e.position, e.velocity, 1.1); }
    } else if (e.y < -6) e.retire();
  }

  shift(dz: number) { for (const e of this.units) { e.z += dz; e.position.z += dz; e.group.position.z += dz; } }
}
