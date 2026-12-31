import type { Storage } from '../quality/DeviceProfileManager';

export class ScoreManager {
  best: number;
  value: number;

  static KEY = 'nebula-rift-best';

  constructor(private storage: Storage) {
    const saved = Number(storage.read(ScoreManager.KEY));
    this.best = Number.isFinite(saved) ? Math.max(0, saved) : 0;
    this.reset();
  }

  reset() { this.value = 0; }
  add(points: number) { this.value += points; }

  /** true = rekor baru. */
  finish() {
    if (this.value <= this.best) return false;
    this.best = this.value;
    this.storage.write(ScoreManager.KEY, String(this.best));
    return true;
  }
}
