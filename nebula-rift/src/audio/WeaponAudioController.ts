import type * as THREE from 'three';
import { COMBAT } from '../core/config';
import { rand } from '../core/math';
import { SOUNDS } from './sounds';
import type { AudioManager, VoiceHandle } from './AudioManager';

export class WeaponAudioController {
  audio: AudioManager;
  charging: VoiceHandle | null;

  constructor(audio: AudioManager) { this.audio = audio; this.reset(); }

  reset() { this.charging = null; }

  detect() { this.audio.release(this.charging); this.charging = this.audio.play('charge', { volume: 0.12, rate: SOUNDS.charge[0] / COMBAT.weapon.lockTime / 1.4, priority: 1 }); }
  lock() { this.audio.release(this.charging); this.audio.play('lock', { bus: 'ui', volume: 0.17, priority: 3 }); }
  fire() { this.audio.play('fire', { volume: 0.3, rate: rand(1.25, 1.45), priority: 2 }); }
  hit(position: THREE.Vector3) { this.audio.play('hit', { at: position, volume: 0.55, rate: rand(0.92, 1.1), priority: 3 }); }
  flare(position: THREE.Vector3) { this.audio.play('flare', { at: position, volume: 0.9, rate: rand(0.95, 1.05), priority: 4 }); }
}
