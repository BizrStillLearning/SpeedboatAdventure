/*
 * KONFIGURASI
 * Dunia memanjang ke +Z dan periodik setiap `period`. Semua fungsi (sungai, noise,
 * terrain, ombak) punya periode yang sama, jadi z dan z + period identik.
 * Posisi di sungai = (z, lat, y); lat positif = +X = sisi kiri layar.
 */
import { PROFILES } from '../quality/profiles';
import type { QualityProfile } from '../quality/profiles';

export const CONFIG = {
  graphics: PROFILES.high,  // diganti applyProfile() sebelum dunia dibangun
  seed: 41,
  period: 5120,         // panjang dunia sebelum berulang (kelipatan 128 dan chunkLength)
  chunkLength: 160,
  chunksAhead: 7,
  terrain: {
    rows: 72,           // resolusi searah sungai per chunk
    columns: 66,        // resolusi ke tiap sisi; rapat di dekat sungai, renggang di kejauhan
    halfExtent: 680,
    weights: { large: 1, medium: 1, fine: 1 }, // bobot tiga skala noise
  },
  treesPerChunk: 4200,  // x 32 chunk = sekitar 134 ribu pohon
  snowLine: 92,         // ketinggian rata-rata garis salju
  boatSpeed: 62,
  viewDistance: 1080,
  // Matahari rendah di depan: azimuth diukur dari arah perjalanan (+Z), dalam derajat.
  sun: { elevation: 12, azimuth: 1, radius: 0.021, intensity: 9, ambient: 1.9 },
  atmosphere: { density: 1.55, turbidity: 3.4, mieG: 0.78, intensity: 7.5, haze: 1 },
  exposure: 1.05,
  bloom: { threshold: 2, strength: 0.22, radius: 0.95 },
  // Kecepatan dalam m/detik; shutter = lama rana dalam detik; maxRadius = panjang jejak maksimum terhadap tinggi layar.
  motionBlur: { minSpeed: 44, maxSpeed: 86, minStrength: 0, maxStrength: 1, shutter: 0.015, maxRadius: 0.034 },
  grading: { contrast: 1.1, saturation: 1.16, temperature: 0.02, shadowTint: [0.84, 1, 1.2], highlightTint: [1.08, 1, 0.84], balance: [1, 1, 1] },
  vignette: 0.32,
  grain: 0.07,
  shake: { speed: 1, minSpeed: 56, maxSpeed: 86, explosion: 1.1, falloff: 60, range: 220, duration: 0.9 },
};

/** Terapkan profil kualitas. Harus dipanggil sebelum Game dibuat. Hanya nilai tampilan yang berubah: COMBAT tidak disentuh. */
export function applyProfile(profile: QualityProfile) {
  CONFIG.graphics = profile;
  Object.assign(CONFIG.terrain, profile.terrain);
  CONFIG.chunksAhead = profile.chunksAhead; CONFIG.viewDistance = profile.viewDistance; CONFIG.treesPerChunk = profile.treesPerChunk;
}

/** Aturan permainan. Kecepatan dalam m/detik, sudut dalam radian, waktu dalam detik. */
export const COMBAT = {
  armor: 100, damage: { missile: 30, bullet: 4, cliff: 34 }, recovery: 15, breakTime: 4,
  speed: { min: 30, cruise: 62, max: 84, accelerate: 20, brake: 30, coast: 10 },
  steer: { rate: 1.1, center: 2.6, drift: 0.32 },            // laju putar, tarikan kembali lurus, dorongan keluar di tikungan
  cliff: { warn: 7, hull: 3, push: 0.75, cooldown: 1.4 },
  weapon: { range: 185, cone: 0.42, lockTime: 0.45, reload: 0.28, damage: 10, speed: 190, turn: 75 },
  flare: { capacity: 5, reload: 5, burn: 3, heat: 3.2 },      // heat: panas flare dibanding mesin kapal
  missile: { life: 7, radius: 2.4, lag: 0.22, range: 150, cone: 0.8, commit: 34 },
  bulletSpeed: 105, bulletRadius: 1.7,
};

export const COLOR = {
  deepWater: 0x046673, water: 0x10a6a8, shallow: 0x6fd8c8, foam: 0xe6f5f8,
  basalt: 0x23282d, ash: 0x6d757c, rust: 0x4f4a46, sand: 0x5d574c, stone: 0x6a6d6e, moss: 0x4a5636, snow: 0xf1f6fb, snowShade: 0xb4cbe0,
  silver: 0xa7b1b8, graphite: 0x23292f, steel: 0x9aa5ad, bronze: 0x8a6a4a, cockpit: 0x063c48, engine: 0x12b8e6,
  enemyHull: 0x353a42, enemyTrim: 0x8b4a24, enemyGlow: 0xff7a18,
};
