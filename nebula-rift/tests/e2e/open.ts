import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

/** Buka build produksi dan kumpulkan semua masalah: kesalahan, peringatan, dan permintaan ke luar. */
export async function open(page: Page, query = '') {
  const problems: string[] = [];
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') problems.push(m.text()); });
  page.on('pageerror', e => problems.push(e.message));
  page.on('request', r => { if (!/^(http:\/\/localhost:4173|blob:|data:)/.test(r.url())) problems.push(`permintaan luar: ${r.url()}`); });
  await page.goto(`/?uji&${query}`);
  await page.waitForFunction(() => 'game' in window, null, { timeout: 45_000 });
  return problems;
}

export const read = <T>(page: Page, body: (game: any) => T) => page.evaluate(`(${body})(window.game)`) as Promise<T>;
export const state = (page: Page) => read(page, g => g.state.name);
/** Armor tidak berkurang, supaya permainan tidak berakhir di tengah tes. */
export const immortal = (page: Page) => read(page, g => { g.hurt = () => {}; });
export { expect };
