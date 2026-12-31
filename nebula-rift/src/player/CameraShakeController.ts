import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { REDUCED_MOTION, damp, lerp, smooth } from '../core/math';

/*
 * CAMERA: kamera kejar dengan peredaman, dan getaran sebagai lapisan di atasnya.
 */
export class CameraShakeController {
  move: THREE.Vector3;
  turn: THREE.Vector3;
  impulse: number;
  phase: number;
  rumble: number;

  constructor() { this.move = new THREE.Vector3(); this.turn = new THREE.Vector3(); this.reset(); }

  reset() { this.impulse = 0; this.phase = 0; this.rumble = 0; this.move.set(0, 0, 0); this.turn.set(0, 0, 0); }

  /** Ledakan: penuh di dekat kamera, melemah menurut kuadrat jarak, nol di luar jangkauan. */
  explode(distance: number, scale: number = 1) {
    const { explosion, falloff, range } = CONFIG.shake;
    this.impulse = Math.min(1, this.impulse + scale * explosion / (1 + (distance / falloff) ** 2) * (1 - smooth(range * 0.7, range, distance)));
  }

  /** Benturan pada kapal sendiri. */
  hit(amount: number) { this.impulse = Math.min(1, Math.max(this.impulse, amount)); }

  /** Osilasi halus dari tiga gelombang yang tidak sefrekuensi: tidak berulang jelas, tidak menghentak. */
  static wave(t: number, seed: number) { return Math.sin(t + seed) * 0.5 + Math.sin(t * 1.73 + seed * 2.1) * 0.3 + Math.sin(t * 0.61 + seed * 3.7) * 0.2; }

  update(dt: number, speed: number) {
    const { speed: amount, minSpeed, maxSpeed, duration } = CONFIG.shake, { wave } = CameraShakeController, fast = smooth(minSpeed, maxSpeed, speed);
    this.impulse = Math.max(0, this.impulse - dt / duration); // selalu habis paling lama `duration` detik
    this.rumble = damp(this.rumble, fast * amount, 2, dt);
    this.phase += dt * lerp(9, 21, fast); // fase diintegralkan, jadi frekuensi bisa berubah tanpa lompatan
    const p = this.phase, q = p * 2.1, r = REDUCED_MOTION ? 0 : this.rumble, k = REDUCED_MOTION ? 0 : this.impulse ** 2;
    this.move.set(wave(p, 1) * r * 0.05 + wave(q, 4) * k * 0.75, wave(p, 2) * r * 0.06 + wave(q, 5) * k * 0.6, 0);
    this.turn.set(wave(p, 3) * r * 0.0011 + wave(q, 6) * k * 0.012, wave(p, 7) * r * 0.0009 + wave(q, 8) * k * 0.012, wave(p, 9) * r * 0.0022 + wave(q, 10) * k * 0.03);
  }

  /** Ditambahkan ke transformasi yang dihitung ulang tiap frame, jadi tidak pernah menumpuk. */
  apply(view: THREE.PerspectiveCamera) {
    view.translateX(this.move.x); view.translateY(this.move.y);
    view.rotateX(this.turn.x); view.rotateY(this.turn.y); view.rotateZ(this.turn.z);
  }
}
