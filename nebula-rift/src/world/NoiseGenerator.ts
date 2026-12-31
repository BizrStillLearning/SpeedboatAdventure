import { TAU, lerp, mod, seededRandom } from '../core/math';

/*
 * NOISE GENERATOR: gradient noise yang periodik di sumbu Z.
 * Kurva quintic membuat nilai dan turunannya menyambung di setiap sel, dan indeks
 * sel Z di-wrap, sehingga batas pengulangan sama halusnya dengan titik lain.
 */
export class NoiseGenerator {
  period: number;
  perm: Uint8Array;
  gx: Float32Array;
  gz: Float32Array;

  constructor(seed: number, period: number) {
    this.period = period;
    const random = seededRandom(seed), p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    this.perm = Uint8Array.from({ length: 512 }, (_, i) => p[i & 255]);
    this.gx = Float32Array.from({ length: 256 }, (_, i) => Math.cos(i / 256 * TAU));
    this.gz = Float32Array.from({ length: 256 }, (_, i) => Math.sin(i / 256 * TAU));
  }

  /** Noise satu lapis, kira-kira -1..1. Panjang gelombang dibulatkan agar pas dengan periode. */
  sample(x: number, z: number, wavelength: number, layer: number = 0) {
    const cells = Math.max(1, Math.round(this.period / wavelength)), f = cells / this.period;
    x = x * f + layer * 37.7; z *= f;
    const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, { perm, gx, gz } = this;
    const z0 = mod(iz, cells), z1 = (z0 + 1) % cells;
    const dot = (cx: number, cz: number, dx: number, dz: number) => { const h = perm[perm[(cx + layer * 17) & 255] + (cz & 255)]; return gx[h] * dx + gz[h] * dz; };
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
    return 1.5 * lerp(lerp(dot(ix, z0, fx, fz), dot(ix + 1, z0, fx - 1, fz), u),
      lerp(dot(ix, z1, fx, fz - 1), dot(ix + 1, z1, fx - 1, fz - 1), u), v);
  }

  /** Beberapa oktaf dijumlahkan. */
  fbm(x: number, z: number, wavelength: number, octaves: number, layer: number = 0) {
    let sum = 0, amp = 0.5;
    for (let o = 0; o < octaves; o++, amp *= 0.5, wavelength *= 0.5) sum += amp * this.sample(x, z, wavelength, layer + o);
    return sum;
  }

  /** Punggungan tajam, 0..1. */
  ridge(x: number, z: number, wavelength: number, octaves: number, layer: number = 0) {
    let sum = 0, amp = 0.6, total = 0;
    for (let o = 0; o < octaves; o++, amp *= 0.45, wavelength *= 0.5) {
      sum += amp * (1 - Math.min(1, Math.abs(this.sample(x, z, wavelength, layer + o)) * 1.5)) ** 2;
      total += amp;
    }
    return sum / total;
  }
}
