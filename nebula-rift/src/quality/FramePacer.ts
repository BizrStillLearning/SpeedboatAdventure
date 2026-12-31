import { PerformanceMonitor } from './PerformanceMonitor';

/** Mengatur frame mana yang dikerjakan. Layar 120 Hz digambar 60 kali per detik supaya perangkat tidak cepat panas,
    dan bila 60 tidak sanggup dipertahankan, laju dikunci ke 30 yang rata daripada naik turun. */
export class FramePacer {
  target = 60;
  private ticks = new PerformanceMonitor(60);
  private recent = new Float32Array(6);
  private windows = 0;
  private counter = 0;
  private last = -1;

  /** Hz layar yang terukur: tertinggi dari beberapa jendela terakhir, karena GPU yang sibuk hanya bisa membuatnya tampak lebih rendah. */
  get refresh() { return Math.max(...this.recent) || 60; }
  get divisor() { return Math.max(1, Math.floor(this.refresh / this.target + 0.15)); }
  /** Jarak antar frame yang diharapkan, dalam detik. */
  get interval() { return this.divisor / this.refresh; }

  /** Dipanggil tiap requestAnimationFrame; true = kerjakan frame ini. */
  tick(now: number) {
    if (this.last >= 0 && now > this.last) this.ticks.push((now - this.last) / 1000);
    this.last = now;
    if (this.ticks.full) { this.recent[this.windows++ % this.recent.length] = 1 / Math.max(this.ticks.percentile(0.15), 1 / 240); this.ticks.reset(); }
    return this.counter++ % this.divisor === 0;
  }
}
