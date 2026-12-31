import type { SoundName } from './sounds';
import type * as THREE from 'three';
import { CONFIG } from '../core/config';
import { clamp } from '../core/math';
import type { Game } from '../core/Game';
import type { AudioManager } from './AudioManager';

export class EnvironmentAudioController {
  canyon: THREE.PositionalAudio[];
  wind: THREE.PositionalAudio[];

  constructor(audio: AudioManager) {
    const pair = (name: SoundName, reference: number) => [-1, 1].map(side => { const a = audio.surround(name, 'air'); a.setRefDistance(reference); a.userData.side = side; return a; });
    this.canyon = pair('canyon', 60); this.wind = pair('wind', 8);
  }

  update(dt: number, { boat, path, camera }: Game) {
    const drive = Math.min(1.25, boat.speed / CONFIG.boatSpeed), turn = clamp(boat.bank * 1.5, -0.6, 0.6);
    for (const a of this.canyon) { path.place(boat.z + 40, a.userData.side * 70, 38, a.userData.point); a.setVolume(0.36); } // dari kedua dinding ngarai
    for (const a of this.wind) { // di kedua telinga; sisi luar tikungan menerima angin lebih kencang
      a.userData.point.set(-a.userData.side * 5, 1, -3).applyMatrix4(camera.view.matrixWorld);
      a.setVolume(0.24 * drive ** 3 * (1 + turn * a.userData.side)); a.setPlaybackRate(0.7 + 0.35 * drive);
    }
  }
}
