import type * as THREE from 'three';
import { CONFIG } from '../core/config';
import { clamp, rand } from '../core/math';
import { WaterSystem } from '../world/WaterSystem';
import type { Game } from '../core/Game';
import type { AudioManager } from './AudioManager';

export class WaterAudioController {
  audio: AudioManager;
  rush: THREE.PositionalAudio | THREE.Audio<GainNode>;
  banks: THREE.PositionalAudio[];
  bow: number;
  rise: number;
  rest: number;

  constructor(audio: AudioManager) {
    this.audio = audio;
    this.rush = audio.loop('rush', 'air');
    this.banks = [-1, 1].map(side => { const a = audio.surround('river', 'air'); a.setRefDistance(14); a.userData.side = side; return a; });
    this.reset();
  }

  reset() { this.bow = 0; this.rise = 0; this.rest = 0; }

  impact({ position, strength }: { position: THREE.Vector3; strength: number }) {
    this.audio.play('splash', { at: position, volume: 1.5 * strength, rate: rand(0.88, 1.08), priority: 3 });
  }

  update(dt: number, { boat, path, time }: Game) {
    const { audio } = this, drive = boat.speed / CONFIG.boatSpeed, lean = Math.abs(boat.bank);
    this.rush.setVolume(0.19 * drive ** 2 + 0.2 * lean); this.rush.setPlaybackRate(0.8 + 0.25 * drive);
    for (const a of this.banks) { path.place(boat.z + 8, a.userData.side * path.halfWidth(boat.z), 0.5, a.userData.point); a.setVolume(0.26); }
    // Haluan menghantam puncak gelombang: gelombang yang sama dengan yang mengayun kapal.
    const bow = WaterSystem.height(boat.position.x, boat.z + 4, time), rise = (bow - this.bow) / dt;
    this.rest -= dt;
    if (this.rise > 0 && rise <= 0 && bow > 0.06 && this.rest <= 0) {
      audio.play('slap', { bus: 'air', volume: clamp((bow * 1.6 + lean * 0.4) * drive ** 2, 0.08, 0.5), rate: rand(0.85, 1.2), priority: 1 });
      this.rest = rand(0.35, 0.8);
    }
    this.bow = bow; this.rise = rise;
  }
}
