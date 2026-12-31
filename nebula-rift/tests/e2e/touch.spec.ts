import { test } from '@playwright/test';
import { expect, immortal, open, read, state } from './open';

test.use({ viewport: { width: 800, height: 360 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });

test('multi-touch: kemudi, gas, dan flare bersamaan', async ({ page }) => {
  const problems = await open(page, 'kualitas=low'), cdp = await page.context().newCDPSession(page);
  const touch = (type: string, ...points: [id: number, x: number, y: number][]) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: points.map(([id, x, y]) => ({ id, x, y })) });
  await page.tap('#play'); expect(await state(page)).toBe('playing'); await immortal(page);
  await touch('touchStart', [1, 120, 280]); await touch('touchStart', [1, 120, 280], [2, 740, 280]); await touch('touchMove', [1, 60, 280], [2, 740, 230]);
  expect(await read(page, g => g.input.read())).toMatchObject({ steer: expect.closeTo(0.6, 0.1), throttle: expect.closeTo(0.72, 0.1) });
  await touch('touchStart', [1, 60, 280], [2, 740, 230], [3, 648, 298]); expect(await read(page, g => g.flares.count)).toBe(4);
  expect(await read(page, g => g.input.read().steer)).toBeGreaterThan(0.5);
  await touch('touchEnd', [1, 60, 280]); await page.waitForTimeout(50); expect(await read(page, g => g.input.read())).toMatchObject({ steer: 0, throttle: expect.closeTo(0.72, 0.1) });
  await touch('touchEnd'); expect(await read(page, g => g.input.read())).toEqual({ steer: 0, throttle: 0 });
  await page.tap('#pause'); expect(await state(page)).toBe('paused'); await page.tap('#resume'); expect(await state(page)).toBe('playing');
  expect(problems).toEqual([]);
});

test('kendali tidak saling menutupi pada beberapa ukuran layar', async ({ page }) => {
  await open(page, 'kualitas=low'); await page.tap('#play'); await immortal(page);
  for (const [width, height] of [[640, 360], [800, 360], [915, 412], [1280, 800]]) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(150);
    const boxes = await page.evaluate(() => ['#score', '#controls', '#flare', '#speed', '#armor', '#steer i:first-child', '#throttle i:first-child'].map(q => { const r = document.querySelector(q)!.getBoundingClientRect(); return { q, l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
    for (const a of boxes) {
      expect(a.l >= 0 && a.t >= 0 && a.r <= width && a.b <= height, `${a.q} di dalam layar ${width}x${height}`).toBe(true);
      for (const b of boxes) if (a !== b) expect(a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b, `${a.q} menutupi ${b.q} pada ${width}x${height}`).toBe(false);
    }
  }
});

test('posisi tegak meminta perangkat diputar', async ({ page }) => {
  await open(page, 'kualitas=low'); await page.tap('#play'); await page.setViewportSize({ width: 360, height: 800 });
  await expect(page.locator('#rotate')).toBeVisible(); expect(await state(page)).toBe('paused');
  await page.setViewportSize({ width: 800, height: 360 }); await expect(page.locator('#rotate')).toBeHidden(); expect(await state(page)).toBe('paused');
});
