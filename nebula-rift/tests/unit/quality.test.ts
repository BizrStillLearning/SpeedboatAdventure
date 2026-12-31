import { describe, expect, it, vi } from 'vitest';
import { AdaptiveQualityManager, PRIORITY } from '../../src/quality/AdaptiveQualityManager';
import type { Knob, Levels } from '../../src/quality/AdaptiveQualityManager';
import { DeviceProfileManager } from '../../src/quality/DeviceProfileManager';
import { FramePacer } from '../../src/quality/FramePacer';
import type { GraphicsCapabilities } from '../../src/quality/GraphicsCapabilityDetector';
import { PerformanceMonitor } from '../../src/quality/PerformanceMonitor';
import { ResolutionScaler } from '../../src/quality/ResolutionScaler';
import { MemoryStorage } from './headless';

const steps: Levels = { resolution: 3, shadows: 2, particles: 2, reflection: 2, post: 2, terrain: 2, vegetation: 2 };
function manager(frame: (levels: Levels) => number) { // frame = waktu frame yang dihasilkan tingkat sekarang
  const changes: Knob[] = [], overload = vi.fn(), m = new AdaptiveQualityManager({ ...steps }, (_, knob) => changes.push(knob), overload);
  return { m, changes, overload, play: (seconds: number, budget = 1 / 60) => { for (let t = 0; t < seconds;) { const dt = frame(m.levels); m.update(dt, budget); t += dt; } } };
}

describe('AdaptiveQualityManager', () => {
  it('menurunkan menurut urutan prioritas sampai habis', () => {
    const { changes, overload, play } = manager(() => 0.05); play(120);
    expect([...new Set(changes)]).toEqual(PRIORITY); expect(changes).toHaveLength(15); expect(overload).toHaveBeenCalledTimes(1);
  });
  it('diam saat lancar dan mengabaikan satu frame tersendat', () => {
    const { m, changes, play } = manager(() => 1 / 60); play(5); m.update(0.2, 1 / 60); m.update(3, 1 / 60); play(5); expect(changes).toEqual([]);
  });
  it('waktu frame di antara dua ambang tidak mengubah apa pun', () => {
    const { changes, play } = manager(() => 1 / 60 * 1.1); play(60); expect(changes).toEqual([]);
  });
  it('perubahan berjarak minimal masa jeda ditambah satu jendela', () => {
    let time = 0; const at: number[] = [], m = new AdaptiveQualityManager({ ...steps }, () => at.push(time), () => {});
    for (; time < 30; time += 0.022) m.update(0.022, 1 / 60);
    for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1]).toBeGreaterThan(AdaptiveQualityManager.COOLDOWN + 1.5);
  });
  it('rata-rata baik tetapi satu dari delapan frame terlewat: turun', () => {
    let n = 0; const { changes, play } = manager(l => l.resolution || n++ % 8 ? 1 / 30 : 1 / 20); play(8, 1 / 30); expect(changes).toEqual(['resolution']);
  });
  it('restart mengembalikan mutu penuh selain resolusi', () => {
    const { m, play } = manager(() => 0.05); play(20); m.restart(2); expect(m.levels).toEqual({ resolution: 2, shadows: 0, particles: 0, reflection: 0, post: 0, terrain: 0, vegetation: 0 }); expect(m.exhausted).toBe(false);
  });
  it('kembali naik setelah lancar, dan percobaan yang gagal makin jarang', () => {
    const { m, changes, play } = manager(l => l.resolution ? 1 / 60 : 0.021); play(400); // tingkat 0 terlalu berat, tingkat 1 pas
    expect(m.levels.resolution).toBe(1); expect(changes.length).toBeGreaterThan(3); expect(changes.length).toBeLessThan(14); expect(m.patience).toBeGreaterThan(90);
  });
  it('beban sementara dipulihkan sepenuhnya', () => {
    let heavy = true; const { m, play } = manager(() => heavy ? 0.024 : 1 / 60); play(12); expect(Object.values(m.levels).some(Boolean)).toBe(true);
    heavy = false; play(200); expect(Object.values(m.levels).every(v => v === 0)).toBe(true);
  });
});

describe('FramePacer', () => {
  const rate = (hz: number, target = 60) => { const p = new FramePacer(); p.target = target; let n = 0; for (let i = 0; i < hz * 12; i++) if (p.tick(i * 1000 / hz) && i >= hz * 2) n++; return n / 10; };
  it.each([[60, 60, 60], [120, 60, 60], [144, 60, 72], [90, 60, 90], [60, 30, 30], [120, 30, 30], [90, 30, 30]])('layar %i Hz, target %i: %i fps', (hz, target, want) => expect(rate(hz, target)).toBeCloseTo(want, 0));
});

describe('PerformanceMonitor', () => {
  it('jendela bergulir dan persentil', () => {
    const m = new PerformanceMonitor(10); expect(m.average).toBe(0); for (let i = 0; i < 9; i++) m.push(1); expect(m.full).toBe(false);
    for (let i = 0; i < 10; i++) m.push(2); expect(m.average).toBe(2); m.push(9); expect(m.percentile(0.95)).toBe(9); expect(m.percentile(0.5)).toBe(2);
  });
});

describe('ResolutionScaler', () => {
  it('memegang batas kerapatan, jumlah piksel, ukuran GPU, dan tinggi minimum', () => {
    const s = new ResolutionScaler({ pixelRatio: 2, maxPixels: 1e6 }, 4096); expect(s.measure(800, 360, 3)).toEqual({ width: 1490, height: 670 });
    s.scale = 0.5; const { width, height } = s.measure(800, 360, 3); expect(width * height).toBeLessThan(260_000); expect(height).toBeGreaterThanOrEqual(270);
    expect(new ResolutionScaler({ pixelRatio: 2, maxPixels: 1e9 }, 2048).measure(3000, 1000, 2).width).toBe(2048);
    expect(new ResolutionScaler({ pixelRatio: 2, maxPixels: 1e6 }, 4096).measure(0, 0, 1)).toEqual({ width: 1, height: 1 });
  });
});

describe('DeviceProfileManager', () => {
  const gpu: GraphicsCapabilities = { webgl2: true, hdr: true, highp: true, maxSize: 8192, maxSamples: 4, software: false, score: 100, memory: 8, renderer: '' };
  const choose = (over: Partial<GraphicsCapabilities>, storage = new MemoryStorage(), now = 0) => new DeviceProfileManager(storage, () => now).choose({ ...gpu, ...over }).name;
  it('memilih dari kemampuan yang diukur', () => {
    expect(choose({})).toBe('high'); expect(choose({ score: 34 })).toBe('medium'); expect(choose({ score: 9 })).toBe('low');
    expect(choose({ hdr: false })).toBe('low'); expect(choose({ software: true })).toBe('low'); expect(choose({ memory: 2 })).toBe('low'); expect(choose({ memory: 0 })).toBe('high');
  });
  it('mengingat profil yang terlalu berat selama tujuh hari, dan tahan catatan rusak', () => {
    const storage = new MemoryStorage(); new DeviceProfileManager(storage, () => 0).tooHeavy('high');
    expect(choose({}, storage, 1000)).toBe('medium'); expect(choose({}, storage, 8 * 86400e3)).toBe('high');
    const phone = new MemoryStorage(), half = (now: number) => new DeviceProfileManager(phone, () => now).halfRate({ ...gpu, score: 5 }); expect(new DeviceProfileManager(phone).halfRate({ ...gpu, score: 0.94 })).toBe(true); expect(half(0)).toBe(false);
    new DeviceProfileManager(phone, () => 0).tooHeavy('low'); expect(half(1000)).toBe(true); expect(half(8 * 86400e3)).toBe(false);
    storage.write(DeviceProfileManager.KEY, '{rusak'); expect(choose({}, storage)).toBe('high');
  });
});
