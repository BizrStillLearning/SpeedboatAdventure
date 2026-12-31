import type * as THREE from 'three';
import { CONFIG } from '../core/config';
import { clamp, damp, rand } from '../core/math';
import type { Game } from '../core/Game';
import type { AudioManager } from './AudioManager';

/** Identitas utama permainan: inti rendah, dua turbin di kiri-kanan, desing tinggi, dan deru afterburner. */
export class EngineAudioController {
  tone: BiquadFilterNode;

  audio: AudioManager;
  core: THREE.Audio;
  whine: THREE.Audio;
  roar: THREE.Audio;
  turbines: THREE.PositionalAudio[];
  life: number;
  speed: number | null;
  push: number;
  pitch: number;
  armed: boolean;
  rest: number;

  constructor(audio: AudioManager) {
    this.audio = audio;
    const { context } = audio.listener;
    this.tone = context.createBiquadFilter();
    this.tone.type = 'lowpass'; this.tone.Q.value = 0.6;
    audio.bus.engine.disconnect(); audio.bus.engine.connect(this.tone).connect(audio.ducks[0]);
    this.core = audio.loop('core', 'engine'); this.whine = audio.loop('whine', 'engine'); this.roar = audio.loop('roar', 'engine');
    this.turbines = [-1, 1].map(side => {
      const turbine = audio.surround('turbine', 'engine'); turbine.setRefDistance(20);
      turbine.userData.side = side;
      return turbine;
    });
    this.reset();
  }

  reset() { this.life = 1; this.speed = null; this.push = 0; this.pitch = 0.6; this.armed = true; this.rest = 0; }

  update(dt: number, { boat, effects }: Game) {
    const { audio } = this, before = this.speed ?? boat.speed;
    this.speed = boat.speed;
    this.push = damp(this.push, (boat.speed - before) / dt, 6, dt); // percepatan halus, m/detik kuadrat
    const drive = boat.speed / CONFIG.boatSpeed, power = effects.afterburner.power.value; // nilai yang sama menggerakkan panjang api
    this.pitch = damp(this.pitch, 0.42 + 0.58 * drive ** 1.6 + clamp(this.push * 0.014, -0.1, 0.16), 3.2, dt);
    const life = this.life = damp(this.life, boat.alive ? 1 : 0, 3, dt); // mesin mati bersama kapal
    this.core.setPlaybackRate(this.pitch); this.core.setVolume(0.34 * life);
    this.whine.setPlaybackRate(this.pitch ** 1.4); this.whine.setVolume((0.025 + 0.045 * power ** 2) * life);
    this.roar.setPlaybackRate(0.75 + 0.25 * power); this.roar.setVolume(0.26 * power * life);
    for (const t of this.turbines) {
      t.setPlaybackRate(this.pitch ** 1.2 * (1 + t.userData.side * 0.004)); // selisih kecil antar mesin menghasilkan denyut
      t.setVolume((0.12 + 0.14 * drive) * life);
      t.userData.point.set(t.userData.side * 1.68, 0.74, -6).applyMatrix4(boat.group.matrixWorld);
    }
    this.tone.frequency.setTargetAtTime(clamp(900 + 3600 * power + this.push * 320, 600, 9000), audio.now, 0.08);
    // Dorongan dan pelepasan tekanan hanya pada perubahan gas yang nyata, tidak beruntun.
    this.rest -= dt;
    if (Math.abs(this.push) < 0.8) this.armed = true;
    if (this.armed && this.rest <= 0 && Math.abs(this.push) > 2.2) {
      const boost = this.push > 0;
      audio.play(boost ? 'boost' : 'vent', { bus: 'engine', volume: boost ? 0.6 : 0.3, rate: rand(0.94, 1.06), priority: 2 });
      this.armed = false; this.rest = 2.5;
    }
  }
}
