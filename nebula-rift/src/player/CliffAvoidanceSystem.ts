import { COMBAT } from '../core/config';
import { smooth } from '../core/math';
import type { RiverPath } from '../world/RiverPath';
import type { Speedboat } from './Speedboat';

/** Jarak ke dinding sungai, dorongan menjauh yang naik perlahan, dan benturan. */
export class CliffAvoidanceSystem {
  path: RiverPath;
  level: number;
  side: number;
  gap: number;
  cooldown: number;

  constructor(path: RiverPath) { this.path = path; this.reset(); }

  reset() { this.level = 0; this.side = 0; this.gap = 99; this.cooldown = 0; }

  /** Mengembalikan dorongan bertanda (+ = ke kiri). Lebih lemah daripada kemudi penuh: pemain tetap bisa menabrak. */
  push(boat: Speedboat) {
    const { warn, hull, push } = COMBAT.cliff, side = Math.sign(boat.lat + boat.latSpeed * 0.3) || 1;
    const now = this.path.halfWidth(boat.z) - hull - side * boat.lat;
    const soon = this.path.halfWidth(boat.z + boat.speed * 0.3) - hull - side * (boat.lat + boat.latSpeed * 0.3);
    this.gap = Math.min(now, soon); this.side = side;
    this.level = smooth(warn, 0, this.gap);
    return -side * this.level * push;
  }

  /** Setelah posisi baru: tahan di batas sungai dan pantulkan. true = benturan baru. */
  collide(boat: Speedboat, dt: number) {
    this.cooldown -= dt;
    const limit = this.path.halfWidth(boat.z) - COMBAT.cliff.hull, side = Math.sign(boat.lat);
    if (Math.abs(boat.lat) < limit) return false;
    boat.lat = side * limit;
    boat.yaw = -side * 0.2;
    if (this.cooldown > 0) return false;
    this.cooldown = COMBAT.cliff.cooldown;
    boat.speed *= 0.6;
    return true;
  }
}
