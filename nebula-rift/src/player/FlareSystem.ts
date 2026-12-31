import * as THREE from 'three';
import { COMBAT, CONFIG } from '../core/config';
import { REFLECTED } from '../core/geometry';
import { damp, smooth } from '../core/math';
import type { Game } from '../core/Game';
import type { Flare } from '../core/types';

/** Umpan panas: dilepas dari buritan, terang lalu padam. Rudal menilainya sendiri di MissileGuidanceSystem. */
export class FlareSystem {
  game: Game;

  flares: Flare[];
  light: THREE.PointLight;
  count: number;
  timer: number;
  side: number;

  constructor(game: Game, scene: THREE.Scene) {
    this.game = game;
    this.flares = Array.from({ length: 6 }, () => ({ z: 0, lat: 0, y: 0, vz: 0, vlat: 0, vy: 0, life: 0, position: new THREE.Vector3() }));
    this.light = new THREE.PointLight(0xffd0a0, 0, 70, 1.6);
    this.light.layers.enable(REFLECTED);
    this.light.visible = CONFIG.graphics.pointLights;
    scene.add(this.light);
    this.reset();
  }

  reset() { this.count = COMBAT.flare.capacity; this.timer = 0; this.side = 1; this.light.intensity = 0; for (const f of this.flares) f.life = 0; }

  release() {
    const { boat, path, effects } = this.game, f = this.flares.find(f => f.life <= 0);
    if (!this.count || !f) return false;
    if (this.count === COMBAT.flare.capacity) this.timer = 0;
    this.count--;
    // Melesat dari buritan ke atas dan ke samping, tetap terlihat di depan kamera sekitar satu detik.
    // Dilempar ke sisi yang ditinggalkan kapal; bila lurus, bergantian.
    this.side = Math.abs(boat.latSpeed) > 3 ? -Math.sign(boat.latSpeed) : -this.side;
    Object.assign(f, { z: path.advance(boat.z, -5.5), lat: boat.lat, y: boat.position.y + 1.2, vz: boat.speed * 1.25, vlat: this.side * 10, vy: 14, life: COMBAT.flare.burn });
    path.place(f.z, f.lat, f.y, f.position);
    effects.signal('flare', f.position);
    return true;
  }

  /** Kecerahan panas sekarang, 1 saat baru menyala dan 0 saat padam. */
  static heat(f: Flare) { return smooth(0, 0.8, f.life); }

  update(dt: number) {
    const { path, effects } = this.game, { capacity, reload } = COMBAT.flare;
    if (this.count < capacity && (this.timer += dt) >= reload) { this.timer -= reload; this.count++; effects.signal('reload'); }
    let glow = 0;
    for (const f of this.flares) {
      if (f.life <= 0) continue;
      f.life -= dt;
      const drag = Math.exp(-0.4 * dt);
      f.vz *= drag; f.vlat *= drag; f.vy = f.vy * drag - 7 * dt;
      f.z = path.advance(f.z, f.vz * dt); f.lat += f.vlat * dt; f.y += f.vy * dt;
      path.place(f.z, f.lat, f.y, f.position);
      if (f.y < 0.2) f.life = 0; // padam di air
      const heat = FlareSystem.heat(f);
      effects.flare(f, dt, heat);
      if (heat > glow) { glow = heat; this.light.position.copy(f.position); }
    }
    this.light.intensity = damp(this.light.intensity, glow * 500, 20, dt);
  }

  shift(dz: number) { for (const f of this.flares) { f.z += dz; f.position.z += dz; } this.light.position.z += dz; }
}
