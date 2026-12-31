import { COMBAT } from '../core/config';
import type { DamageSource } from '../core/types';

export class ArmorSystem {
  value: number;

  constructor() { this.reset(); }

  reset() { this.value = COMBAT.armor; }

  /** Mengembalikan armor yang benar-benar hilang. */
  damage(source: DamageSource) { const before = this.value; this.value = Math.max(0, before - COMBAT.damage[source]); return before - this.value; }
  recover() { const before = this.value; this.value = Math.min(COMBAT.armor, before + COMBAT.recovery); return this.value - before; }
}
