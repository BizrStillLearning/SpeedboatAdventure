import { PerformanceMonitor } from './PerformanceMonitor';

export type Knob = 'resolution' | 'shadows' | 'particles' | 'reflection' | 'post' | 'terrain' | 'vegetation';
/** Tingkat penurunan tiap pengatur; 0 = sesuai profil. */
export type Levels = Record<Knob, number>;

/** Urutan penurunan. Kenaikan berjalan terbalik: yang terakhir diturunkan dikembalikan lebih dulu. */
export const PRIORITY: Knob[] = ['resolution', 'shadows', 'particles', 'reflection', 'post', 'terrain', 'vegetation'];

/**
 * Menyesuaikan grafis dari waktu frame yang terukur. Hanya grafis: aturan permainan tidak pernah lewat sini.
 * Histeresis: ambang turun (15% di atas jatah) dan ambang naik (4%) terpisah, setiap perubahan diikuti jeda,
 * dan kenaikan yang langsung gagal membuat percobaan berikutnya menunggu dua kali lebih lama.
 */
export class AdaptiveQualityManager {
  static SLOW = 1.15;
  static STEADY = 1.04;
  static JUDDER = 1.4;        // satu dari dua puluh frame selama ini terasa tersendat walau rata-ratanya masih baik
  static COOLDOWN = 1.5;      // detik setelah perubahan yang tidak dihitung
  static PATIENCE = 12;       // detik lancar sebelum mencoba naik
  static TRIAL = 30;          // turun lagi dalam waktu ini berarti kenaikan gagal; adegan berat datang tiap puluhan detik

  readonly levels = Object.fromEntries(PRIORITY.map(k => [k, 0])) as Levels;
  readonly monitor = new PerformanceMonitor(90);
  patience = AdaptiveQualityManager.PATIENCE;
  /** Semua pengatur sudah di tingkat terendah dan masih terlalu berat. */
  exhausted = false;
  private history: Knob[] = [];
  private cooldown = 2;       // frame pertama setelah memuat selalu berat
  private steady = 0;
  private sinceRaise = Infinity;

  /** steps = berapa kali tiap pengatur bisa diturunkan pada profil ini. */
  constructor(private steps: Levels, private apply: (levels: Levels, changed: Knob) => void, private onExhausted: () => void) {}

  /** elapsed = waktu frame nyata, budget = jatah waktu frame; keduanya dalam detik. */
  update(elapsed: number, budget: number) {
    const M = AdaptiveQualityManager;
    if (elapsed > 0.25) return; // tersendat sekali (tab baru aktif, iklan sistem): bukan ukuran kemampuan
    this.sinceRaise += elapsed;
    if (this.cooldown > 0) { this.cooldown -= elapsed; return; }
    this.monitor.push(elapsed);
    if (!this.monitor.full) return;
    const average = this.monitor.average;
    if (average > budget * M.SLOW || this.monitor.percentile(0.95) > budget * M.JUDDER) {
      this.lower();
      if (average > budget * 1.6) this.lower(); // jauh dari jatah: dua langkah sekaligus
      return;
    }
    if (average > budget * M.STEADY || this.monitor.percentile(0.95) > budget * 1.2) { this.steady = 0; return; }
    this.steady += elapsed;
    if (this.steady >= this.patience) this.raise();
  }

  /** Jatah waktu baru: semua kembali penuh kecuali resolusi, yang naik sendiri bila ternyata ada kelonggaran. */
  restart(resolution: number) {
    for (const knob of PRIORITY) this.levels[knob] = 0;
    this.levels.resolution = Math.min(resolution, this.steps.resolution);
    this.history = Array(this.levels.resolution).fill('resolution'); this.exhausted = false; this.sinceRaise = Infinity;
    this.settle(AdaptiveQualityManager.COOLDOWN);
    this.apply(this.levels, 'resolution');
  }

  /** Setelah jeda permainan: ukuran lama tidak berlaku lagi. */
  settle(seconds = 1) { this.monitor.reset(); this.steady = 0; this.cooldown = Math.max(this.cooldown, seconds); }

  private lower() {
    const knob = PRIORITY.find(k => this.levels[k] < this.steps[k]);
    if (this.sinceRaise < AdaptiveQualityManager.TRIAL) { this.patience = Math.min(this.patience * 2, 240); this.sinceRaise = Infinity; }
    this.settle(AdaptiveQualityManager.COOLDOWN);
    if (!knob) { if (!this.exhausted) { this.exhausted = true; this.onExhausted(); } return; }
    this.levels[knob]++; this.history.push(knob);
    this.apply(this.levels, knob);
  }

  private raise() {
    const knob = this.history.pop();
    this.steady = 0;
    if (!knob) return;
    this.settle(AdaptiveQualityManager.COOLDOWN);
    this.sinceRaise = 0;
    this.exhausted = false;
    this.levels[knob]--;
    this.apply(this.levels, knob);
  }
}
