import { EnemyTank } from './EnemyTank';
import type { Game } from '../core/Game';
import type { Missile } from '../core/types';

/** Ancaman untuk HUD dan alarm: rudal yang memburu, dan musuh yang sedang membidik dengan rudal. */
export class MissileWarningSystem {
  game: Game;

  threats: Missile[];
  nearest: number;
  locking: boolean;

  constructor(game: Game) { this.game = game; this.reset(); }

  reset() { this.threats = []; this.nearest = Infinity; this.locking = false; }

  update() {
    const { arsenal, enemies } = this.game;
    this.threats = this.game.boat.alive ? arsenal.threats() : [];
    this.nearest = this.threats.reduce((n, m) => Math.min(n, m.distance ?? Infinity), Infinity);
    this.locking = enemies.units.some(e => e.alive && (e.state === 'aim' || e.state === 'attack') && (e instanceof EnemyTank || e.plan === 'missile'));
  }
}
