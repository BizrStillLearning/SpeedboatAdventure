import { rand } from '../core/math';
import { EnemyTank } from './EnemyTank';
import type { Game } from '../core/Game';
import type { Enemy } from '../core/types';

/** idle -> patrol -> detect -> aim -> attack -> patrol; damage dan evade menyela; destroyed ditangani EnemyManager. */
export class EnemyAI {
  game: Game;

  constructor(game: Game) { this.game = game; }

  /** Pemain terlihat: dalam jangkauan, di sudut pandang, dan tidak tertutup tebing. */
  sees(e: Enemy) {
    const { boat, enemies } = this.game, gap = e.z - boat.z;
    return gap > 15 && gap < (e instanceof EnemyTank ? 330 : 280) && Math.abs(Math.atan2(boat.lat - e.lat, gap)) < 1.1 && enemies.visible(e.position, boat.position);
  }

  threatened(e: Enemy) { return this.game.weapon.shots.some(s => s.life > 0 && s.target === e && e.z - s.z < 55); }

  update(e: Enemy, dt: number, armed: boolean) {
    const { boat, arsenal } = this.game, tank = e instanceof EnemyTank, gap = e.z - boat.z, { rules } = e;
    e.clock += dt; e.age += dt; e.cooldown -= dt; e.numb = Math.max(0, e.numb - dt); e.stagger -= dt; e.wary -= dt;
    if (!tank && e.wary <= 0 && ['patrol', 'detect', 'aim'].includes(e.state) && this.threatened(e)) {
      e.wary = 1.3; // satu keputusan menghindar per rentetan tembakan
      if (Math.random() < rules.evade) { e.dodge = e.lat > 0 ? -1 : 1; e.enter('evade'); return; }
    }
    switch (e.state) {
      case 'idle': if (e.clock > 0.3 && gap < (tank ? 330 : 280)) e.enter('patrol'); break;
      case 'patrol': if (armed && e.cooldown <= 0 && this.sees(e)) e.enter('detect'); break;
      case 'detect': if (e.clock > 0.35) e.enter('aim'); break;
      case 'aim': {
        const missile = tank || e.plan === 'missile', ready = tank ? e.aimError < 0.12 : e.facing > 0.85;
        if (!armed || !this.sees(e) || (missile && gap < 130)) { e.enter('patrol'); e.cooldown = 0.6; if (!tank) e.plan = 'gun'; break; }
        if (e.clock > rules.aim && ready && (missile ? arsenal.mayLaunch() : gap < 115)) { e.enter('attack'); e.shots = missile ? rules.salvo : rules.burst; e.trigger = 0; }
        else if (e.clock > 4) { e.enter('patrol'); e.cooldown = 1; }
        break;
      }
      case 'attack': {
        const missile = tank || e.plan === 'missile';
        if (e.shots > 0 && armed) {
          if ((e.trigger -= dt) > 0) break;
          if (missile) { arsenal.launch(e, e.shots % 2 ? 1 : -1); e.trigger = 0.45; } else { arsenal.shoot(e, e.shots % 2 ? 1 : -1); e.trigger = 0.11; }
          e.shots--;
        } else if (e.clock > 0.3) {
          e.cooldown = rules.cooldown * rand(0.8, 1.3);
          if (!tank) e.plan = e.plan === 'gun' && Math.random() < 0.6 ? 'missile' : 'gun';
          e.enter('patrol');
        }
        break;
      }
      case 'damage': if (e.clock > 0.22) { e.dodge = e.lat > 0 ? -1 : 1; e.enter(!tank && Math.random() < rules.evade ? 'evade' : 'patrol'); } break;
      case 'evade': if (e.clock > 0.95) e.enter('patrol'); break;
    }
  }
}
