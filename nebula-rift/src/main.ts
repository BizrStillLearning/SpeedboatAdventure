import { Capacitor } from '@capacitor/core';
import { applyProfile } from './core/config';
import { Game } from './core/Game';
import { DeviceProfileManager } from './quality/DeviceProfileManager';
import { GraphicsCapabilityDetector } from './quality/GraphicsCapabilityDetector';
import type { Platform } from './platform/Platform';

const message = document.getElementById('message')!;
const show = (title: string, detail = '') => { message.textContent = title; const small = document.createElement('small'); small.textContent = detail; message.append(small); };

async function createPlatform(): Promise<Platform> {
  return Capacitor.isNativePlatform() ? new (await import('./platform/AndroidPlatform')).AndroidPlatform() : new (await import('./platform/WebPlatform')).WebPlatform();
}

async function start() {
  const query = new URLSearchParams(location.search), platform = await createPlatform();
  await platform.init();
  // GPU diperiksa dan diukur lebih dulu; dunia baru dibangun setelah profilnya diketahui.
  const capabilities = new GraphicsCapabilityDetector().detect();
  if (query.has('ldr')) capabilities.hdr = false;
  if (!capabilities.webgl2) { show('WebGL 2 tidak tersedia', 'Perbarui browser atau Android System WebView, dan aktifkan akselerasi hardware.'); return; }
  const profiles = new DeviceProfileManager(platform), profile = profiles.choose(capabilities, query.get('kualitas'));
  applyProfile(profile);
  const game = new Game(document.getElementById('stage')!, platform, capabilities, profiles);
  await game.load((label, done) => show(label, `${Math.round(done * 100)}%`));
  if (query.has('uji')) Object.assign(window, { game, capabilities }); // untuk Playwright dan pemeriksaan di perangkat
  game.loop();
}

start().catch(error => { console.error(error); show('Game gagal dimuat', 'Tutup aplikasi lain lalu coba lagi.'); });
