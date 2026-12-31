import { test } from '@playwright/test';
import { expect, immortal, open, read } from './open';

test.use({ viewport: { width: 960, height: 540 } });

for (const query of ['kualitas=low', 'kualitas=medium', 'kualitas=high', 'ldr']) test(`profil ${query}: tanpa kesalahan, gambar terisi, memori tetap`, async ({ page }) => {
  const problems = await open(page, query); await page.click('#play'); await immortal(page);
  const memory = () => read(page, g => { const { geometries, textures } = g.renderer.info.memory; return { geometries, textures, programs: g.renderer.info.programs.length }; });
  await read(page, g => { for (let i = 0; i < 5700; i++) { g.step(1 / 60); if (i % 60 === 0) g.render(); } }); const first = await memory(); // 95 detik: satu putaran dunia, jadi semua chunk dan efek sudah pernah dibuat
  await read(page, g => { for (let round = 0; round < 3; round++) { for (let i = 0; i < 1200; i++) { g.step(1 / 60); if (i % 60 === 0) g.render(); } g.restart(); } g.render(); });
  const last = await memory(); expect(last.textures).toBeLessThanOrEqual(first.textures + 1); expect(last.geometries).toBeLessThanOrEqual(first.geometries + 6); // jenis musuh yang jarang bisa baru terunggah belakangan; chunk yang bocor akan menambah 20 lebih
  expect(last.programs).toBeLessThanOrEqual(first.programs + 1);
  // Gambar tidak hitam, tidak putih, dan tidak rata.
  const image = await read(page, g => { g.render(); const gl = g.renderer.getContext(), w = gl.canvas.width, h = gl.canvas.height, d = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); let sum = 0, square = 0; for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; sum += v; square += v * v; } const n = w * h, mean = sum / n; return { mean, spread: Math.sqrt(square / n - mean * mean) }; });
  expect(image.mean).toBeGreaterThan(30); expect(image.mean).toBeLessThan(200); expect(image.spread).toBeGreaterThan(20);
  expect(problems).toEqual([]);
});

test('semua tingkat penurunan bisa diterapkan dan dikembalikan saat bermain', async ({ page }) => {
  const problems = await open(page, 'kualitas=high'); await page.click('#play'); await immortal(page);
  const sizes = await read(page, g => { const out: number[] = [], apply = () => { g.applyQuality(g.quality.levels); for (let i = 0; i < 4; i++) { g.step(1 / 60); g.render(); } out.push(g.renderer.domElement.width); };
    for (const k of Object.keys(g.quality.levels)) while (g.quality.levels[k] < g.quality.steps[k]) { g.quality.levels[k]++; apply(); }
    for (const k of Object.keys(g.quality.levels)) g.quality.levels[k] = 0; apply(); return out; });
  expect(Math.min(...sizes)).toBeLessThan(sizes.at(-1)! * 0.6); expect(sizes).toHaveLength(17); expect(problems).toEqual([]);
});

test('semua suara tersintesis', async ({ page }) => {
  await open(page, 'kualitas=low'); await read(page, g => g.audio.loading);
  const bad = await read(page, g => Object.entries(g.audio.bank.buffers as Record<string, AudioBuffer[]>).filter(([, list]) => !list.length || list.some(b => { let peak = 0; for (const v of b.getChannelData(0)) { if (!Number.isFinite(v)) return true; peak = Math.max(peak, Math.abs(v)); } return peak < 0.1 || peak > 1; })).map(([name]) => name));
  expect(bad).toEqual([]); expect(await read(page, g => Object.keys(g.audio.bank.buffers).length)).toBeGreaterThan(35);
});

test('tetap jalan tanpa jaringan setelah dimuat', async ({ page, context }) => {
  await open(page, 'kualitas=low'); await context.setOffline(true); await page.click('#play'); await immortal(page); await page.waitForTimeout(3000);
  expect(await read(page, g => g.time)).toBeGreaterThan(2);
});
