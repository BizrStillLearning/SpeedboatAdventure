import { defineConfig } from '@playwright/test';

/** Memakai Chrome yang terpasang. Satu per satu: beberapa WebGL sekaligus berebut GPU dan mengacaukan pengukuran. */
export default defineConfig({
  testDir: 'tests/e2e', workers: 1, timeout: 60_000, reporter: 'list',
  use: { baseURL: 'http://localhost:4173', channel: 'chrome', launchOptions: { args: ['--mute-audio', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])] }, screenshot: 'only-on-failure' },
  webServer: { command: 'npm run preview -- --strictPort', url: 'http://localhost:4173', reuseExistingServer: true },
});
