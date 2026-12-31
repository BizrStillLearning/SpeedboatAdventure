import { COMBAT } from '../core/config';
import { clamp, damp } from '../core/math';
import { CliffAvoidanceSystem } from './CliffAvoidanceSystem';
import type { Controls } from '../core/types';
import type { RiverPath } from '../world/RiverPath';
import type { Speedboat } from './Speedboat';

/** Mengubah kemudi menjadi momentum: kemudi memutar haluan, haluan menghasilkan gerak menyamping. */
export class SpeedboatController {
  boat: Speedboat;
  path: RiverPath;
  cliff: CliffAvoidanceSystem;

  constructor(boat: Speedboat, path: RiverPath) { this.boat = boat; this.path = path; this.cliff = new CliffAvoidanceSystem(path); }

  reset() { this.cliff.reset(); }

  /** Kemudi otomatis di layar awal. */
  autopilot() {
    const { boat, path } = this, { rate, drift } = COMBAT.steer, wanted = clamp(path.sample(boat.z + 30).curve * 700, -8, 8);
    return { steer: clamp((wanted - boat.lat) * 0.06 - boat.yaw * 1.5 + path.sample(boat.z).curve * boat.speed * drift / rate, -1, 1), throttle: 0 };
  }

  update(dt: number, time: number, { steer, throttle }: Controls) {
    const { boat, path } = this, { min, cruise, max, accelerate, brake, coast } = COMBAT.speed, { rate, center, drift } = COMBAT.steer;
    const goal = throttle > 0 ? max : throttle < 0 ? min : cruise, change = throttle > 0 ? accelerate : throttle < 0 ? brake : coast;
    const push = clamp((goal - boat.speed) * 2, -change, change);
    boat.speed += push * dt;
    boat.surge = damp(boat.surge, push, 4, dt);
    boat.steer = damp(boat.steer, steer, 8, dt);
    const { curve } = path.sample(boat.z);
    // Tikungan sungai membawa kapal ke sisi luar, jadi pemain harus ikut membelok.
    boat.yaw += ((boat.steer + this.cliff.push(boat)) * rate - curve * boat.speed * drift - boat.yaw * center) * dt;
    boat.move(dt, time);
    return this.cliff.collide(boat, dt);
  }
}
