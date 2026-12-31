import { expect, it } from 'vitest';
import { CONFIG, applyProfile } from '../../src/core/config';
import { PROFILES } from '../../src/quality/profiles';
import { headlessGame, pilot } from './headless';

it('150 detik oleh pilot otomatis: melewati batas dunia, kamera halus, objek tidak bertambah', () => {
  const { game, hands, run, hold } = headlessGame(), camera = game.camera.view.position, before = camera.clone();
  const count = () => { let n = 0; game.scene.traverse(() => { n++; }); return n; }, objects = count();
  let jump = 0, buried = 0; game.hurt = () => {};
  run(150, t => {
    pilot(game, hands, hold);
    if (before.z - camera.z > CONFIG.period / 2) before.z -= CONFIG.period;
    if (t > 1) jump = Math.max(jump, before.distanceTo(camera));
    before.copy(camera); if (game.world.terrain.height(camera.x, camera.z) > camera.y - 1) buried++;
  });
  expect(game.boat.distance).toBeGreaterThan(CONFIG.period); expect(game.boat.z).toBeLessThan(CONFIG.period);
  expect(jump).toBeLessThan(2.7); expect(buried).toBe(0); expect(game.waves.number).toBeGreaterThanOrEqual(4); expect(count()).toBe(objects);
});

it('jeda ditolak di layar awal, dan melanjutkan butuh perintah pemain', () => {
  const { game } = headlessGame();
  expect(game.pause('x')).toBe(true); expect(game.paused).toBe(true); expect(game.pause('y')).toBe(false); expect(game.reason).toBe('x');
  expect(game.perform('flare')).toBe(false); expect(game.perform('pause')).toBe(true); expect(game.state.name).toBe('playing');
  game.boat.sink(); game.state.go('dying'); game.pause(); game.resume(); expect(game.state.name).toBe('dying'); // jeda saat tenggelam tidak menghidupkan kembali
});

it('profil grafis tidak mengubah permainan sedikit pun', () => {
  const play = (name: 'low' | 'medium' | 'high') => {
    const random = Math.random; let seed = 7; Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    applyProfile(PROFILES[name]);
    try {
      const { game, hands, run, hold } = headlessGame(); run(45, () => pilot(game, hands, hold));
      return [game.boat.z, game.boat.lat, game.armor.value, game.score.value, game.waves.number, game.arsenal.launched, game.enemies.destroyed];
    } finally { Math.random = random; applyProfile(PROFILES.high); }
  };
  const high = play('high'); expect(high[4]).toBeGreaterThan(0); expect(play('low')).toEqual(high); expect(play('medium')).toEqual(high);
});
