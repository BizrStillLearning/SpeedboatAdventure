import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { difficulty } from '../../src/combat/difficulty';
import { COMBAT } from '../../src/core/config';
import { headlessGame } from './headless';

/** Tanpa gelombang, supaya satu aturan diuji sendirian. */
function quiet() { const h = headlessGame(); h.game.waves.rest = 1e9; return h; }
const attacker = (h: ReturnType<typeof quiet>, ahead: number, lat: number, y: number, rules = difficulty(1)) =>
  ({ rules, velocity: new THREE.Vector3(), muzzle: () => ({ z: h.game.path.advance(h.game.boat.z, ahead), lat, y }) });

describe('kapal', () => {
  it('gas menaikkan dan rem menurunkan kecepatan', () => {
    const { game, hands, run } = quiet();
    run(4); const cruise = game.boat.speed;
    hands.throttle = 1; run(3); expect(game.boat.speed).toBeGreaterThan(cruise + 15);
    hands.throttle = -1; run(3); expect(game.boat.speed).toBeLessThan(cruise - 20);
  });
  it('steer positif membelok ke kiri dan memiringkan lambung', () => {
    const { game, hands, run } = quiet();
    run(3, () => { game.boat.lat = game.boat.yaw = 0; }); hands.steer = 1; run(0.6);
    expect(game.boat.lat).toBeGreaterThan(3); expect(game.boat.bank).toBeLessThan(-0.15);
  });
  it('tanpa kemudi tetap aman dari tebing', () => {
    const { game, run } = quiet();
    run(80); expect(game.armor.value).toBe(100);
  });
  it('menabrak tebing dihitung satu kali', () => {
    const { game, hands, run } = quiet();
    hands.steer = 1; expect(run(6, () => game.armor.value < 100)).toBeLessThan(6);
    run(0.5); expect(game.armor.value).toBe(100 - COMBAT.damage.cliff);
  });
});

describe('rudal dan flare', () => {
  function duel(evade: number, drop: number, fps = 60) {
    const h = quiet(), { game, hands, run, hold } = h, { boat, arsenal } = game;
    run(2, () => { boat.lat = boat.yaw = 0; });
    arsenal.launch(attacker(h, 200, 6, 9), 1);
    const m = arsenal.missiles[0], last = m.dir.clone();
    let rate = 0, decoyed = false, released = false;
    run(5, () => {
      const time = (m.distance ?? 200) / (m.speed + boat.speed);
      hands.steer = evade && time < evade ? 1 : hold();
      if (drop && !released && time < drop) released = game.flares.release();
      if (m.life > 0) { rate = Math.max(rate, last.angleTo(m.dir) * fps); last.copy(m.dir); decoyed ||= !!m.decoy; }
      return m.life <= 0;
    }, fps);
    return { armor: game.armor.value, rate, decoyed };
  }
  it('mengejar dan kena dengan laju belok terbatas', () => {
    const { armor, rate } = duel(0, 0);
    expect(armor).toBe(70); expect(rate).toBeLessThanOrEqual(difficulty(1).missileTurn + 0.01);
  });
  it('manuver tajam sesaat sebelum kena meloloskan kapal', () => expect(duel(0.8, 0).armor).toBe(100));
  it('flare tepat waktu mengalihkan', () => expect(duel(0, 1)).toMatchObject({ armor: 100, decoyed: true }));
  it('flare terlambat tidak menolong', () => expect(duel(0, 0.2)).toMatchObject({ armor: 70, decoyed: false }));
  it('hasilnya sama pada 30 fps', () => {
    expect(duel(0, 0, 30).armor).toBe(70); expect(duel(0.8, 0, 30).armor).toBe(100); expect(duel(0, 1, 30).armor).toBe(100);
  });
  it('lima flare habis lalu terisi satu per lima detik', () => {
    const { game, run } = quiet();
    for (let i = 0; i < 5; i++) expect(game.flares.release()).toBe(true);
    expect(game.flares.release()).toBe(false);
    expect(run(6, () => game.flares.count === 1)).toBeCloseTo(5, 1);
    run(30); expect(game.flares.count).toBe(5);
  });
});

describe('musuh', () => {
  const rules = { ...difficulty(1), evade: 1 };
  const passive = ({ game }: ReturnType<typeof quiet>) => { game.armor.value = 100; game.weapon.hold = 0; game.weapon.locked = false; };
  it('peluru mengurangi 4 armor', () => {
    const h = quiet(); h.game.arsenal.shoot(attacker(h, 60, h.game.boat.lat, 5, { ...rules, spread: 0 }), 1); h.run(1.5);
    expect(h.game.armor.value).toBe(96);
  });
  it('pesawat melewati semua keadaan lalu meluncurkan rudal', () => {
    const h = quiet(), { enemies, arsenal } = h.game, states = new Set<string>();
    enemies.spawn('aircraft', rules); enemies.aircraft[0].plan = 'missile';
    h.run(25, () => { states.add(enemies.aircraft[0].state); passive(h); return arsenal.launched; });
    expect(arsenal.launched).toBeGreaterThan(0); expect([...states]).toEqual(expect.arrayContaining(['idle', 'patrol', 'detect', 'aim', 'attack']));
  });
  it('tank berdiri di tanah, di luar air, dan meluncurkan rudal', () => {
    const h = quiet(), { enemies, arsenal, boat, path, world } = h.game;
    for (let i = 0; i < 24; i++) {
      boat.z = 100 + i * 200; enemies.spawn('tanks', rules); const t = enemies.tanks[0], p = t.group.position;
      expect(Math.abs(world.terrain.height(p.x, p.z) - p.y)).toBeLessThan(0.05); expect(Math.abs(t.lat)).toBeGreaterThan(path.halfWidth(t.z) + 2); t.retire();
    }
    boat.z = 100; enemies.spawn('tanks', rules); h.run(40, () => { passive(h); return arsenal.launched; }); expect(arsenal.launched).toBeGreaterThan(0);
  });
  it('kunci otomatis menghancurkan pesawat dan memberi skor', () => {
    const { game, run } = quiet(); game.enemies.spawn('aircraft', { ...rules, evade: 0 }); game.enemies.aircraft[0].plan = 'gun';
    run(40, () => { game.armor.value = 100; return game.enemies.destroyed; });
    expect(game.enemies.destroyed).toBe(1); expect(game.score.value).toBe(100);
  });
});

describe('gelombang dan akhir permainan', () => {
  it('gelombang selesai memulihkan armor dan menambah skor', () => {
    const { game, run } = headlessGame(); run(4); game.armor.value = 50; game.waves.queue = []; for (const e of game.enemies.units) e.retire(); run(0.1);
    expect(game.armor.value).toBe(65); expect(game.score.value).toBe(100); expect(game.waves.active).toBe(false);
  });
  it('kesulitan naik', () => {
    const waves = [1, 2, 3, 5, 8, 15].map(difficulty);
    for (const key of ['aircraft', 'tanks', 'health', 'speed', 'missiles', 'missileSpeed'] as const) for (let i = 1; i < waves.length; i++) expect(waves[i][key]).toBeGreaterThanOrEqual(waves[i - 1][key]);
  });
  it('pemain pasif kalah, rekor tersimpan, dan mulai ulang bersih', () => {
    const { game, run } = headlessGame(); game.score.value = 40;
    run(240, () => { game.weapon.hold = 0; game.weapon.locked = false; return game.state.is('over'); });
    expect(game.state.name).toBe('over'); expect(game.platform.read('nebula-rift-best')).toBe(String(game.score.best)); expect(game.score.best).toBeGreaterThanOrEqual(40);
    expect(game.restart()).toBe(true);
    expect(game).toMatchObject({ armor: { value: 100 }, score: { value: 0 }, waves: { number: 0 }, flares: { count: 5 } }); expect(game.enemies.alive).toBe(0);
  });
});
