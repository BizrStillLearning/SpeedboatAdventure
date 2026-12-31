import { test } from '@playwright/test';
import { expect, immortal, open, read, state } from './open';

test.use({ viewport: { width: 1280, height: 720 } });

test('keyboard: mulai, kemudi, gas, flare, jeda, senyap, mulai ulang', async ({ page }) => {
  const problems = await open(page, 'kualitas=low');
  expect(await state(page)).toBe('menu');
  await page.keyboard.press('Space'); expect(await state(page)).toBe('playing'); await immortal(page);
  await page.waitForTimeout(1500);
  const lat = await read(page, g => g.boat.lat); await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(500); await page.keyboard.up('ArrowLeft');
  expect(await read(page, g => g.boat.lat)).toBeGreaterThan(lat + 1);
  await page.keyboard.down('ArrowUp'); await page.waitForTimeout(1500); await page.keyboard.up('ArrowUp'); expect(await read(page, g => g.boat.speed)).toBeGreaterThan(65);
  await page.keyboard.press('f'); expect(await read(page, g => g.flares.count)).toBe(4);
  await page.keyboard.press('Space'); expect(await state(page)).toBe('paused');
  const time = await read(page, g => g.time); await page.waitForTimeout(400); expect(await read(page, g => g.time)).toBe(time);
  await page.keyboard.press('m'); expect(await read(page, g => g.audio.muted)).toBe(true);
  await page.keyboard.press('Space'); expect(await state(page)).toBe('playing');
  await page.keyboard.press('r'); expect(await read(page, g => [g.flares.count, g.score.value])).toEqual([5, 0]);
  await expect(page.locator('#steer')).toBeHidden();
  expect(problems).toEqual([]);
});

test('latar belakang: jeda dan suara berhenti, tidak melanjutkan sendiri', async ({ page }) => {
  await open(page, 'kualitas=low'); await page.click('#play'); await immortal(page);
  await page.waitForFunction(() => (window as any).game.audio.ready);
  const visibility = (hidden: boolean) => page.evaluate(hidden => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden }); document.dispatchEvent(new Event('visibilitychange')); }, hidden);
  await visibility(true); expect(await state(page)).toBe('paused'); await page.waitForFunction(() => (window as any).game.audio.listener.context.state === 'suspended');
  await visibility(false); await page.waitForFunction(() => (window as any).game.audio.listener.context.state === 'running');
  await page.waitForTimeout(500); expect(await state(page)).toBe('paused');
  await page.click('#resume'); expect(await state(page)).toBe('playing');
  await page.evaluate(() => window.dispatchEvent(new Event('blur'))); expect(await state(page)).toBe('paused');
});

test('skor terbaik dan volume tersimpan', async ({ page }) => {
  await open(page, 'kualitas=low'); await read(page, g => { g.score.value = 777; g.score.finish(); g.audio.setVolume('music', 0.25); });
  await open(page, 'kualitas=low'); expect(await read(page, g => [g.score.best, g.audio.volumes.music])).toEqual([777, 0.25]); await expect(page.locator('#best')).toContainText('777');
});

test('konteks GPU hilang lalu kembali', async ({ page }) => {
  await open(page, 'kualitas=medium'); await page.click('#play'); await immortal(page); await page.waitForTimeout(500);
  await page.evaluate(() => { const g = (window as any).game; (window as any).gpu = g.renderer.getContext().getExtension('WEBGL_lose_context'); (window as any).gpu.loseContext(); });
  await page.waitForFunction(() => (window as any).game.lost); expect(await state(page)).toBe('paused');
  await page.keyboard.press('Space'); expect(await state(page)).toBe('paused');
  await page.evaluate(() => (window as any).gpu.restoreContext()); await page.waitForFunction(() => !(window as any).game.lost);
  await page.click('#resume'); await page.waitForTimeout(800);
  const light = await read(page, g => { g.render(); const gl = g.renderer.getContext(), p = new Uint8Array(4); gl.readPixels(gl.canvas.width >> 1, gl.canvas.height * 0.3 | 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p); return p[0] + p[1] + p[2]; });
  expect(light).toBeGreaterThan(20); expect(await state(page)).toBe('playing');
});
