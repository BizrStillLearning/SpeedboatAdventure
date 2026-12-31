import { clamp } from '../core/math';
import type { RiverPoint } from '../core/types';
import type { Speedboat } from '../player/Speedboat';

export class CollisionSystem {
  /** Dua benda yang bergerak lurus selama satu frame: kena bila jarak terdekatnya di bawah radius. Laju tinggi tidak bisa menembus. */
  static swept(a0: RiverPoint, a1: RiverPoint, b1: Speedboat, b0: { z: number; lat: number }, radius: number) {
    const by = b1.position.y + 0.7, x = a0.lat - b0.lat, y = a0.y - by, z = a0.z - b0.z, dx = a1.lat - b1.lat - x, dy = a1.y - a0.y, dz = a1.z - b1.z - z;
    const t = clamp(-(x * dx + y * dy + z * dz) / Math.max(dx * dx + dy * dy + dz * dz, 1e-9), 0, 1);
    // Lambung panjang ke depan: sumbu z dihitung setengahnya.
    return Math.hypot(x + dx * t, y + dy * t, (z + dz * t) * 0.5) < radius;
  }
}
