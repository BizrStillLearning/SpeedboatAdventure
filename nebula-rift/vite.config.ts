import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './', // jalur relatif: sama untuk hosting di subfolder dan untuk WebView Android
  build: { target: 'es2022', chunkSizeWarningLimit: 900, assetsInlineLimit: 0 },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
