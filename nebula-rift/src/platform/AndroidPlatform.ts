import { App } from '@capacitor/app';
import { Preferences } from '@capacitor/preferences';
import type { LifecycleEvents, Platform } from './Platform';

/** Aplikasi Android lewat Capacitor: Preferences, siklus hidup Activity, dan tombol kembali.
    Orientasi lanskap dan layar penuh diatur di sisi native (AndroidManifest.xml, MainActivity). */
export class AndroidPlatform implements Platform {
  readonly name = 'android';
  private cache = new Map<string, string>();

  /** Preferences asinkron, sedangkan permainan membaca langsung: semua nilai dimuat sekali di awal. */
  async init() {
    try {
      const { keys } = await Preferences.keys();
      for (const key of keys) { const { value } = await Preferences.get({ key }); if (value !== null) this.cache.set(key, value); }
    } catch (error) { console.warn('Penyimpanan tidak terbaca:', error); }
  }

  read(key: string) { return this.cache.get(key) ?? null; }

  write(key: string, value: string) {
    this.cache.set(key, value);
    Preferences.set({ key, value }).catch(error => console.warn('Gagal menyimpan:', error));
  }

  watch(events: LifecycleEvents) {
    let visible = true;
    const change = (value: boolean) => { if (value === visible) return; visible = value; if (value) events.foreground(); else events.background(); };
    App.addListener('appStateChange', ({ isActive }) => change(isActive));
    document.addEventListener('visibilitychange', () => change(!document.hidden)); // cadangan bila Activity tidak mengabari
    App.addListener('backButton', () => { if (!events.back()) App.minimizeApp(); });
  }
}
