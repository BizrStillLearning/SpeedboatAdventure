import { COMBAT } from '../core/config';
import { difficulty } from './difficulty';
import type { Game } from '../core/Game';
import type { EnemyType } from '../core/types';
import type { Rules } from './difficulty';

/*
 * GELOMBANG DAN SKOR
 */
export class WaveManager {
  game: Game;

  number: number;
  rules: Rules;
  queue: EnemyType[];
  rest: number;
  active: boolean;
  gap: number;

  constructor(game: Game) { this.game = game; this.reset(); }

  reset() { this.number = 0; this.rules = difficulty(1); this.queue = []; this.rest = 2.5; this.active = false; this.gap = 0; }

  begin() {
    this.number++; this.active = true; this.gap = 0;
    this.rules = difficulty(this.number);
    const { aircraft, tanks } = this.rules;
    this.queue = [];
    for (let i = 0; i < Math.max(aircraft, tanks); i++) { if (i < aircraft) this.queue.push('aircraft'); if (i < tanks) this.queue.push('tanks'); }
    this.game.onWave(this.number);
  }

  get remaining() { return this.queue.length + this.game.enemies.alive; }

  update(dt: number) {
    if (!this.active) { if ((this.rest -= dt) <= 0) this.begin(); return; }
    if (this.queue.length) {
      if ((this.gap -= dt) <= 0 && this.game.enemies.spawn(this.queue[0], this.rules)) { this.queue.shift(); this.gap = 1.6; }
    } else if (!this.game.enemies.alive) { this.active = false; this.rest = COMBAT.breakTime; this.game.onWaveCleared(this.number); }
  }
}
