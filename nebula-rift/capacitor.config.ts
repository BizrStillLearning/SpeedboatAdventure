import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.nebularift.game',
  appName: 'NEBULA RIFT',
  webDir: 'dist',
  backgroundColor: '#10171b',
  server: { errorPath: 'usang.html' },
  android: { minWebViewVersion: 111 }, // satuan cqh, WebGL 2, dan sintaks ES2022 yang dipakai build
};

export default config;
