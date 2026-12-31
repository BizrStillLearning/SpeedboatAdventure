import type * as THREE from 'three';
import { clamp, damp } from '../core/math';
import type { Game } from '../core/Game';
import type { AudioManager } from './AudioManager';

type Layer = 'pad' | 'bass' | 'drums' | 'tension';

/** Musik: alas selalu ada, bas dan drum masuk bersama gelombang, lapis tegang naik saat ada ancaman. */
export class MusicController {
  layers: Record<Layer, THREE.Audio>;
  levels: Record<Layer, number>;

  constructor(audio: AudioManager) {
    const layer = (name: Layer) => audio.loop(name, 'score', 0);
    this.layers = { pad: layer('pad'), bass: layer('bass'), drums: layer('drums'), tension: layer('tension') }; // semua mulai di titik yang sama
    this.reset();
  }

  reset() { this.levels = { pad: 0, bass: 0, drums: 0, tension: 0 }; }

  update(dt: number, { waves, warning, boat, armor }: Game) {
    const on = boat.alive ? 1 : 0, fight = waves.active ? 1 : 0, danger = clamp(warning.threats.length * 0.5 + (warning.locking ? 0.25 : 0) + (armor.value < 35 ? 0.3 : 0), 0, 1);
    const goal = { pad: 0.55, bass: 0.18 + 0.42 * fight, drums: 0.12 + 0.48 * fight, tension: fight * (0.08 + 0.4 * danger) };
    for (const name of Object.keys(this.layers) as Layer[]) this.layers[name].setVolume(this.levels[name] = damp(this.levels[name], goal[name] * on, on ? 1.4 : 3, dt));
  }
}
