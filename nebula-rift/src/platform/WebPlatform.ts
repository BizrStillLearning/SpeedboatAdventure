import type { LifecycleEvents, Platform } from './Platform';

/** Browser desktop: localStorage dan Page Visibility API. */
export class WebPlatform implements Platform {
  readonly name = 'web';

  async init() {}

  // Penyimpanan bisa diblokir browser; permainan tetap jalan tanpa menyimpan.
  read(key: string) { try { return localStorage.getItem(key); } catch { return null; } }
  write(key: string, value: string) { try { localStorage.setItem(key, value); } catch { /* tidak tersimpan */ } }

  watch(events: LifecycleEvents) {
    addEventListener('blur', () => events.inactive());
    document.addEventListener('visibilitychange', () => { if (document.hidden) events.background(); else events.foreground(); });
    addEventListener('pagehide', () => events.background());
    addEventListener('pageshow', () => { if (!document.hidden) events.foreground(); });
  }
}
