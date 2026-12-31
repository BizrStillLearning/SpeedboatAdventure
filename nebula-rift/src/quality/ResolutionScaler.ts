import type { QualityProfile } from './profiles';

/** Ukuran gambar yang dirender. Kanvas direntangkan CSS ke ukuran layar, jadi HUD tetap tajam. */
export class ResolutionScaler {
  static MIN_HEIGHT = 270;
  scale = 1;

  /** maxSize = sisi terpanjang yang diizinkan GPU untuk tekstur maupun renderbuffer. */
  constructor(private profile: Pick<QualityProfile, 'pixelRatio' | 'maxPixels'>, private maxSize: number) {}

  /** Lebar dan tinggi dalam piksel untuk kanvas berukuran css pada layar dengan kerapatan ratio. */
  measure(cssWidth: number, cssHeight: number, ratio: number) {
    const { pixelRatio, maxPixels } = this.profile, area = Math.max(1, cssWidth * cssHeight);
    let k = Math.min(ratio, pixelRatio);
    k = Math.min(k, Math.sqrt(maxPixels / area)) * this.scale;
    k = Math.max(k, Math.min(ratio, ResolutionScaler.MIN_HEIGHT / Math.max(1, cssHeight)));
    k = Math.min(k, this.maxSize / Math.max(cssWidth, cssHeight, 1));
    return { width: Math.max(1, Math.floor(cssWidth * k)), height: Math.max(1, Math.floor(cssHeight * k)) };
  }
}
