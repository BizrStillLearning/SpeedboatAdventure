import { beforeEach, expect, it, vi } from 'vitest';
import { AndroidPlatform } from '../../src/platform/AndroidPlatform';

const native = vi.hoisted(() => ({ saved: new Map<string, string>(), listeners: {} as Record<string, (event?: any) => void>, minimize: vi.fn(), broken: false }));
vi.mock('@capacitor/app', () => ({ App: { addListener: (name: string, run: () => void) => { native.listeners[name] = run; }, minimizeApp: native.minimize } }));
vi.mock('@capacitor/preferences', () => ({ Preferences: {
  keys: async () => { if (native.broken) throw new Error('rusak'); return { keys: [...native.saved.keys()] }; },
  get: async ({ key }: { key: string }) => ({ value: native.saved.get(key) ?? null }),
  set: async ({ key, value }: { key: string; value: string }) => { native.saved.set(key, value); },
} }));

beforeEach(() => { native.saved.clear(); native.broken = false; native.minimize.mockClear(); vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false })); });

it('nilai tersimpan terbaca langsung setelah init pada sesi berikutnya', async () => {
  const first = new AndroidPlatform(); await first.init(); first.write('nebula-rift-best', '900'); expect(first.read('nebula-rift-best')).toBe('900');
  const next = new AndroidPlatform(); await next.init(); expect(next.read('nebula-rift-best')).toBe('900'); expect(next.read('lain')).toBeNull();
});

it('Preferences yang rusak tidak menggagalkan permainan', async () => {
  native.broken = true; const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const platform = new AndroidPlatform(); await platform.init(); expect(platform.read('x')).toBeNull(); expect(warn).toHaveBeenCalled(); warn.mockRestore();
});

it('dua sumber kabar latar belakang menghasilkan satu kejadian, dan tombol kembali mengecilkan bila tidak dipakai', () => {
  const calls: string[] = []; let used = true;
  new AndroidPlatform().watch({ inactive: () => calls.push('inactive'), background: () => calls.push('background'), foreground: () => calls.push('foreground'), back: () => used });
  native.listeners.appStateChange({ isActive: false }); Object.assign(document, { hidden: true }); document.dispatchEvent(new Event('visibilitychange'));
  native.listeners.appStateChange({ isActive: true }); expect(calls).toEqual(['background', 'foreground']);
  native.listeners.backButton(); expect(native.minimize).not.toHaveBeenCalled(); used = false; native.listeners.backButton(); expect(native.minimize).toHaveBeenCalledOnce();
});
