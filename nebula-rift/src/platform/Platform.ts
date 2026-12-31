import type { Storage } from '../quality/DeviceProfileManager';

export interface LifecycleEvents {
  /** Pemain tidak lagi memperhatikan permainan, tetapi halaman masih terlihat. */
  inactive(): void;
  /** Tidak terlihat: hentikan permainan dan suara. */
  background(): void;
  /** Terlihat lagi. Permainan tetap dijeda sampai pemain melanjutkannya sendiri. */
  foreground(): void;
  /** Tombol kembali. false = tidak dipakai permainan. */
  back(): boolean;
}

/** Semua yang berbeda antara browser desktop dan aplikasi Android. */
export interface Platform extends Storage {
  readonly name: 'web' | 'android';
  /** Menyiapkan penyimpanan; setelah ini read() boleh dipanggil. */
  init(): Promise<void>;
  watch(events: LifecycleEvents): void;
}
