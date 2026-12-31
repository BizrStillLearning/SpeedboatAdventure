import type { EnemyAircraft } from '../enemy/EnemyAircraft';
import type * as THREE from 'three';
import { clamp, damp, lerp, rand } from '../core/math';
import type { Game } from '../core/Game';
import type { DamageSource, Missile } from '../core/types';
import type { AudioManager, VoiceHandle } from './AudioManager';

type Jet = THREE.PositionalAudio & { level: number; unit: EnemyAircraft | null };

/** Mesin pesawat, senapan, rudal yang melintas, dan alarm rudal. */
export class EnemyAudioController {
  audio: AudioManager;
  flights: Map<Missile, { distance: number | null; handle: VoiceHandle | null }>;
  jets: Jet[];
  beep: number;
  pulse: number;

  constructor(audio: AudioManager) {
    this.audio = audio; this.flights = new Map();
    this.jets = [0, 1].map(() => Object.assign(audio.surround('jet', 'world'), { level: 0, unit: null as EnemyAircraft | null }));
    this.reset();
  }

  reset() { for (const f of this.flights.values()) this.audio.release(f.handle); this.flights.clear(); this.beep = 0; this.pulse = 0.7; }

  launch(m: Missile) {
    this.audio.play('launch', { at: m.mesh.position, volume: 1.1, rate: rand(0.92, 1.08), priority: 4 });
    this.audio.release(this.flights.get(m)?.handle ?? null);
    this.flights.set(m, { distance: null, handle: this.audio.play('missile', { follow: m.mesh.position, volume: 0.9, priority: 3, loop: true }) });
  }

  gun(position: THREE.Vector3) { this.audio.play('gun', { at: position, volume: 0.75, rate: rand(0.9, 1.12), priority: 2 }); }
  whiz(position: THREE.Vector3) { this.audio.play('whiz', { at: position, volume: 0.5, rate: rand(0.9, 1.15), priority: 1 }); }

  hurt({ source, position }: { source: DamageSource; position: THREE.Vector3 }) {
    if (source === 'cliff') this.audio.play('scrape', { at: position, volume: 1, priority: 5 });
    this.audio.play('armor', { volume: { missile: 0.75, cliff: 0.6, bullet: 0.24 }[source], rate: source === 'bullet' ? rand(1.5, 1.9) : rand(0.9, 1.05), priority: source === 'bullet' ? 2 : 5 });
  }

  /** Jeda antar bunyi alarm: 0,62 detik saat jauh, 0,08 detik saat rudal hampir kena. */
  static interval(distance: number) { return lerp(0.08, 0.62, clamp((distance - 15) / 190, 0, 1)); }

  update(dt: number, { camera, enemies, warning, boat }: Game) {
    const { audio } = this;
    // Pitch rudal mengikuti laju mendekat atau menjauh dari kamera (Doppler), jadi terdengar melintas.
    for (const [m, f] of this.flights) {
      if (m.life <= 0) { audio.release(f.handle); this.flights.delete(m); continue; }
      const distance = m.mesh.position.distanceTo(camera.view.position), away = f.distance === null ? 0 : (distance - f.distance) / dt;
      f.distance = distance;
      if (audio.owns(f.handle)) f.handle!.voice.audio.setPlaybackRate(clamp(343 / (343 + away), 0.6, 1.8));
    }
    const near = enemies.aircraft.filter(e => e.alive).sort((a, b) => a.z - b.z);
    this.jets.forEach((jet, i) => {
      if (!jet.unit || !near.includes(jet.unit)) { jet.level = damp(jet.level, 0, 8, dt); if (jet.level < 0.02) jet.unit = near.find(e => !this.jets.some(j => j.unit === e)) ?? null; }
      else { jet.level = damp(jet.level, 0.5, 3, dt); jet.userData.point.copy(jet.unit.position); jet.setPlaybackRate(0.85 + jet.unit.speed / 300 + i * 0.05); }
      jet.setVolume(jet.level);
    });
    // Alarm hanya selama ada rudal yang memburu; satu bunyi pendek setiap kali, jadi berhenti sendiri.
    if (!boat.alive || warning.nearest === Infinity) { this.beep = 0; return; }
    this.pulse = EnemyAudioController.interval(warning.nearest);
    if ((this.beep -= dt) <= 0) { this.beep = this.pulse; audio.play('alarm', { bus: 'ui', volume: 0.16, rate: lerp(1.2, 1, clamp(warning.nearest / 150, 0, 1)), priority: 4 }); }
  }
}
