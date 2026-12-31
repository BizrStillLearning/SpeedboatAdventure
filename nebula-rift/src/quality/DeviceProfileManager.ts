import { PROFILES } from './profiles';
import type { GraphicsCapabilities } from './GraphicsCapabilityDetector';
import type { ProfileName, QualityProfile } from './profiles';

export interface Storage { read(key: string): string | null; write(key: string, value: string): void }

const ORDER: ProfileName[] = ['low', 'medium', 'high'];

/** Memilih profil dari kemampuan yang diukur, dan mengingat bila sesi lalu ternyata terlalu berat. */
export class DeviceProfileManager {
  static KEY = 'nebula-rift-quality';
  /** Juta operasi shader per milidetik minimum untuk tiap profil.
      Acuan: Radeon terintegrasi berskor sekitar 34 butuh 13 ms per frame untuk Medium dan 18 sampai 23 ms untuk High pada 1000x450.
      Mali-G57 satu inti (Unisoc UMS9230H) berskor 0,94: Low paling ringan pun hanya 48 fps, jadi di bawah 2 langsung memakai 30.
      shortcut: dikalibrasi pada satu laptop dan satu ponsel, sesuaikan setelah ada perangkat menengah. */
  static SCORE = { full: 2, medium: 18, high: 70 };
  static REMEMBER = 7 * 24 * 3600e3; // perangkat bisa sekadar panas hari itu, jadi catatan kedaluwarsa

  constructor(private storage: Storage, private now: () => number = Date.now) {}

  /** forced: pilihan uji lewat alamat halaman. */
  choose(capabilities: GraphicsCapabilities, forced?: string | null): QualityProfile {
    if (forced && forced in PROFILES) return PROFILES[forced as ProfileName];
    return PROFILES[ORDER[Math.min(ORDER.indexOf(this.measured(capabilities)), this.limit())]];
  }

  private measured({ hdr, software, maxSize, score, memory }: GraphicsCapabilities): ProfileName {
    const { medium, high } = DeviceProfileManager.SCORE;
    if (!hdr || software || maxSize < 4096 || score < medium || (memory && memory < 3)) return 'low';
    return score < high || (memory && memory < 6) ? 'medium' : 'high';
  }

  /** Profil terendah pun tidak akan mencapai 60 fps, menurut skor atau sesi lalu: langsung mulai pada 30 yang rata. */
  halfRate({ score }: GraphicsCapabilities) { return score < DeviceProfileManager.SCORE.full || this.note().halfRate === true; }

  private limit() {
    const { profile } = this.note();
    return profile && ORDER.includes(profile) ? ORDER.indexOf(profile) : ORDER.length - 1;
  }

  private note(): { profile?: ProfileName; halfRate?: boolean } {
    try {
      const note = JSON.parse(this.storage.read(DeviceProfileManager.KEY) ?? '{}');
      if (this.now() - note.time < DeviceProfileManager.REMEMBER) return note;
    } catch { /* catatan rusak: abaikan */ }
    return {};
  }

  /** Profil ini tidak sanggup dijalankan: mulai berikutnya pakai satu tingkat di bawahnya. */
  tooHeavy(profile: ProfileName) {
    const lower = ORDER[Math.max(0, ORDER.indexOf(profile) - 1)];
    this.storage.write(DeviceProfileManager.KEY, JSON.stringify({ profile: lower, halfRate: profile === 'low', time: this.now() }));
  }
}
