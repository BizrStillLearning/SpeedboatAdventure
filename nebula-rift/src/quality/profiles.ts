export type ProfileName = 'low' | 'medium' | 'high';

/** Pilihan yang tetap selama sesi: sebagian menentukan bentuk geometri dan isi shader, jadi dipilih sebelum dunia dibangun.
    Tidak ada satu pun yang menyentuh aturan permainan. */
export interface QualityProfile {
  name: ProfileName;
  /** Batas piksel perangkat per piksel CSS, dan batas jumlah piksel yang dirender. */
  pixelRatio: number;
  maxPixels: number;
  /** Tingkat resolusi yang boleh dipakai penyesuaian otomatis, dari yang terbaik. */
  resolutions: number[];
  samples: number;
  shadowMap: number;        // 0 = tanpa shadow map; bayangan pegunungan yang dipanggang tetap ada
  pointLights: boolean;
  textureScale: number;
  terrain: { rows: number; columns: number };
  coarseFrom: number;       // chunk ke berapa di depan kamera yang mulai memakai terrain kasar
  chunksAhead: number;
  viewDistance: number;
  treesPerChunk: number;
  particles: number;        // kapasitas dan laju partikel
  reflection: number;       // sisi cube map pantulan dinamis; 0 = hanya pantulan langit
  environment: boolean;     // pencahayaan dari environment map; tanpa itu cahaya langit memakai satu lampu hemisfer
  rocks: number;            // batu lepas per chunk
  simpleWater: boolean;
  simpleRock: boolean;
  simpleAir: boolean;
  cloudOctaves: number;
  bloom: { mips: number; first: number }; // first = pembagi resolusi tingkat pertama (pangkat dua)
  blurSamples: number;      // 0 = tanpa motion blur
}

export const PROFILES: Record<ProfileName, QualityProfile> = {
  low: {
    name: 'low', pixelRatio: 1, maxPixels: 420_000, resolutions: [1, 0.85, 0.72, 0.6], samples: 0, shadowMap: 0, pointLights: false, textureScale: 0.5,
    terrain: { rows: 48, columns: 44 }, coarseFrom: 1, chunksAhead: 5, viewDistance: 760, treesPerChunk: 800, particles: 0.45,
    reflection: 0, environment: false, rocks: 110, simpleWater: true, simpleRock: true, simpleAir: true, cloudOctaves: 2, bloom: { mips: 3, first: 2 }, blurSamples: 0,
  },
  medium: {
    name: 'medium', pixelRatio: 1.5, maxPixels: 1_300_000, resolutions: [1, 0.85, 0.72, 0.6], samples: 2, shadowMap: 1024, pointLights: true, textureScale: 1,
    terrain: { rows: 60, columns: 56 }, coarseFrom: 2, chunksAhead: 6, viewDistance: 910, treesPerChunk: 2600, particles: 0.7,
    reflection: 64, environment: true, rocks: 220, simpleWater: false, simpleRock: false, simpleAir: false, cloudOctaves: 3, bloom: { mips: 4, first: 2 }, blurSamples: 6,
  },
  high: {
    name: 'high', pixelRatio: 2, maxPixels: 3_700_000, resolutions: [1, 0.85, 0.72, 0.6, 0.5], samples: 4, shadowMap: 2048, pointLights: true, textureScale: 1,
    terrain: { rows: 72, columns: 66 }, coarseFrom: 5, chunksAhead: 7, viewDistance: 1080, treesPerChunk: 4200, particles: 1,
    reflection: 128, environment: true, rocks: 300, simpleWater: false, simpleRock: false, simpleAir: false, cloudOctaves: 5, bloom: { mips: 6, first: 1 }, blurSamples: 12,
  },
};
