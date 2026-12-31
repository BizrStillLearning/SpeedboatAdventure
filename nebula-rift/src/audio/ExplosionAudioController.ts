import type * as THREE from 'three';
import { rand } from '../core/math';
import type { AudioManager } from './AudioManager';

export class ExplosionAudioController {
  audio: AudioManager;

  constructor(audio: AudioManager) { this.audio = audio; }

  burst({ position, scale }: { position: THREE.Vector3; scale: number }) {
    const { audio } = this, at = audio.game.boat.position, distance = position.distanceTo(at), near = 1 / (1 + (distance / 70) ** 2), pitch = rand(0.88, 1.12);
    const cutoff = 700 + 15000 * Math.exp(-distance / 60); // udara meredam nada tinggi dari ledakan jauh
    audio.play('blast', { at: position, volume: 2.4 * Math.min(1.3, scale), rate: pitch / Math.sqrt(scale), priority: 5, cutoff });
    audio.play('debris', { at: position, volume: 0.6, rate: rand(0.9, 1.15), priority: 2, delay: rand(0.12, 0.22), cutoff: cutoff * 1.4 });
    audio.play('rumble', { volume: (0.3 + 0.7 * near) * Math.min(1.2, scale), rate: pitch, priority: 3, delay: 0.03 }); // frekuensi rendah tidak berarah
    audio.duck((0.35 + 0.35 * near) * Math.min(1, scale), 0.22);
  }
}
