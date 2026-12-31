/** Jendela bergulir waktu frame dalam detik. Ukurannya tetap, jadi tidak ada alokasi saat bermain. */
export class PerformanceMonitor {
  private samples: Float32Array;
  private sorted: Float32Array;
  private count = 0;

  constructor(size = 90) { this.samples = new Float32Array(size); this.sorted = new Float32Array(size); }

  push(seconds: number) { this.samples[this.count++ % this.samples.length] = seconds; }
  reset() { this.count = 0; }

  /** Baru benar setelah satu jendela penuh: keputusan tidak pernah diambil dari beberapa frame saja. */
  get full() { return this.count >= this.samples.length; }

  get average() {
    const n = Math.min(this.count, this.samples.length);
    let sum = 0;
    for (let i = 0; i < n; i++) sum += this.samples[i];
    return n ? sum / n : 0;
  }

  /** Waktu frame pada persentil p (0..1) dari jendela. */
  percentile(p: number) {
    const n = Math.min(this.count, this.samples.length);
    if (!n) return 0;
    const part = this.sorted.subarray(0, n);
    part.set(this.samples.subarray(0, n));
    part.sort();
    return part[Math.min(n - 1, Math.floor(p * n))];
  }
}
