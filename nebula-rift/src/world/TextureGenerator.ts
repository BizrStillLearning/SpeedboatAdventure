import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { TAU, clamp, mod, seededRandom, smooth } from '../core/math';

/*
 * TEXTURE GENERATOR: semua tekstur dihitung di sini saat halaman dibuka.
 * Noise di-wrap di kedua sumbu, jadi setiap tekstur bisa diulang tanpa garis tepi.
 * Format peta terpaket (satu sampel untuk semua data):
 * R,G = kemiringan normal map, B = ketinggian/ambient occlusion, A = roughness.
 */
type Ctx = CanvasRenderingContext2D;

export class TextureGenerator {
  anisotropy: number;
  random: () => number;
  table: Float32Array;
  cell: { near: number; second: number; id: number; dx: number; dy: number; };

  constructor(seed: number, anisotropy: number) {
    this.anisotropy = anisotropy;
    this.random = seededRandom(seed);
    this.table = Float32Array.from({ length: 4096 }, this.random);
    this.cell = { near: 0, second: 0, id: 0, dx: 0, dy: 0 };
  }

  hash(x: number, y: number, layer: number) { return this.table[(Math.imul(x, 1619) + Math.imul(y, 31337) + Math.imul(layer, 6971)) & 4095]; }

  /** Value noise 0..1 yang berulang setiap `cells` sel. */
  noise(u: number, v: number, cells: number, layer: number = 0, cellsV: number = cells) {
    const x = u * cells, y = v * cellsV, ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10); fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const x0 = mod(ix, cells), x1 = (x0 + 1) % cells, y0 = mod(iy, cellsV), y1 = (y0 + 1) % cellsV;
    const a = this.hash(x0, y0, layer), b = this.hash(x1, y0, layer), c = this.hash(x0, y1, layer), d = this.hash(x1, y1, layer);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  }

  fbm(u: number, v: number, cells: number, octaves: number, layer: number = 0) {
    let sum = 0, amp = 0.5, total = 0;
    for (let o = 0; o < octaves; o++, amp *= 0.5, cells *= 2) { sum += amp * this.noise(u, v, cells, layer + o); total += amp; }
    return sum / total;
  }

  /** Worley: jarak ke titik terdekat dan kedua; dasar retakan, kerikil, dan buih. */
  worley(u: number, v: number, cells: number, layer: number) {
    const x = u * cells, y = v * cells, ix = Math.floor(x), iy = Math.floor(y), out = this.cell;
    out.near = out.second = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = mod(ix + i, cells), cy = mod(iy + j, cells);
      const dx = ix + i + this.hash(cx, cy, layer) - x, dy = iy + j + this.hash(cx, cy, layer + 1) - y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < out.near) { out.second = out.near; out.near = d; out.id = this.hash(cx, cy, layer + 2); out.dx = dx; out.dy = dy; }
      else if (d < out.second) out.second = d;
    }
    return out;
  }

  texture(data: Uint8Array, width: number, height: number, srgb: boolean = false) {
    const t = new THREE.DataTexture(data, width, height, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = this.anisotropy;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }

  /** Buat peta terpaket. fn(u, v, out) mengisi out.h (tinggi 0..1) dan out.a; relief = tinggi / lebar ubin. */
  packed(full: number, relief: number, fn: (u: number, v: number, out: { h: number; a: number }) => void) {
    const size = Math.round(full * CONFIG.graphics.textureScale), height = new Float32Array(size * size), data = new Uint8Array(size * size * 4), out = { h: 0, a: 1 };
    for (let y = 0, i = 0; y < size; y++) for (let x = 0; x < size; x++, i++) {
      fn(x / size, y / size, out);
      height[i] = out.h;
      data[i * 4 + 2] = clamp(out.h, 0, 1) * 255; data[i * 4 + 3] = clamp(out.a, 0, 1) * 255;
    }
    this.normals(height, data, size, size, relief * size / 2, false);
    return this.texture(data, size, size);
  }

  /** Asap dan api: B = gumpalan lembut, A = tekstur menggelembung untuk mengikis tepi. */
  smoke() {
    return this.packed(128, 0.35, (u, v, out) => {
      out.h = clamp((this.fbm(u, v, 4, 5, 60) - 0.5) * 1.7 + 0.5, 0, 1);
      out.a = 1 - this.worley(u, v, 7, 70).near * 0.75 - this.worley(u, v, 15, 74).near * 0.35;
    });
  }

  /** Turunan ketinggian menjadi normal. full = isi juga kanal biru (normal map standar). */
  normals(height: Float32Array, data: Uint8Array, w: number, h: number, scale: number, full: boolean) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const nx = -(height[y * w + (x + 1) % w] - height[y * w + (x + w - 1) % w]) * scale;
      const ny = -(height[((y + 1) % h) * w + x] - height[((y + h - 1) % h) * w + x]) * scale;
      const l = 1 / Math.sqrt(nx * nx + ny * ny + 1), i = (y * w + x) * 4;
      data[i] = (nx * l * 0.5 + 0.5) * 255; data[i + 1] = (ny * l * 0.5 + 0.5) * 255;
      if (full) { data[i + 2] = (l * 0.5 + 0.5) * 255; data[i + 3] = 255; }
    }
  }

  /** MACRO batu: massa besar dan variasi warna. */
  rockMacro() {
    return this.packed(256, 0.1, (u, v, o) => {
      const warp = this.fbm(u, v, 4, 2, 10) * 0.25, ridge = 1 - Math.abs(this.fbm(u + warp, v, 3, 4, 14) * 2 - 1);
      o.h = this.fbm(u, v + warp, 3, 5, 20) * 0.6 + ridge * ridge * 0.4;
      o.a = this.fbm(u + 0.3, v, 5, 4, 30);
    });
  }

  /** MESO batu: bidang patahan miring, retakan, lapisan. */
  rockMeso() {
    return this.packed(512, 0.075, (u, v, o) => {
      const wu = u + (this.fbm(u, v, 6, 3, 40) - 0.5) * 0.09, wv = v + (this.fbm(u, v, 6, 3, 44) - 0.5) * 0.09;
      let c = this.worley(wu, wv, 6, 50);
      const crack = smooth(0, 0.07, c.second - c.near), plane = c.id * 0.5 + (c.dx * (c.id - 0.5) + c.dy * (0.5 - (c.id * 7 % 1))) * 0.5;
      c = this.worley(wu, wv, 17, 60);
      const chip = smooth(0, 0.09, c.second - c.near), small = c.id * 0.16 + (c.dx * (c.id - 0.5) + c.dy * (0.5 - (c.id * 5 % 1))) * 0.24;
      const grain = this.fbm(u, v, 24, 4, 70);
      o.h = 0.12 + (plane + small) * 0.72 + grain * 0.4 - (1 - crack) * 0.13 - (1 - chip) * 0.05;
      o.a = 0.72 + grain * 0.26 + (1 - crack) * 0.15 - c.id * 0.1;
    });
  }

  /** MICRO batu: pori vesikular dan butiran kasar. */
  rockMicro() {
    return this.packed(256, 0.05, (u, v, o) => {
      const grain = this.fbm(u, v, 16, 4, 80), c = this.worley(u, v, 22, 90), pore = c.id > 0.45 ? smooth(0.34, 0.1, c.near) * c.id : 0;
      o.h = 0.32 + grain * 0.68 - pore * 0.55;
      o.a = 0.75 + grain * 0.2 + pore * 0.1;
    });
  }

  /** Kerikil pantai; A = rona tiap batu. */
  gravel() {
    return this.packed(512, 0.05, (u, v, o) => {
      const wu = u + (this.noise(u, v, 40, 100) - 0.5) * 0.01, wv = v + (this.noise(u, v, 40, 101) - 0.5) * 0.01;
      let c = this.worley(wu, wv, 34, 110);
      const fine = Math.max(0, 1 - c.near * 1.5) * 0.4, fineTone = c.id;
      c = this.worley(wu, wv, 13, 120);
      const big = c.id > 0.35 ? Math.sqrt(Math.max(0, 1 - (c.near / (0.28 + c.id * 0.24)) ** 2)) * (0.45 + c.id * 0.5) : 0;
      o.h = Math.max(big, fine) * 0.85 + this.fbm(u, v, 48, 2, 130) * 0.15;
      o.a = big > fine ? c.id : fineTone * 0.7;
    });
  }

  /** Permukaan lunak: dipakai lumut dan salju. */
  ground() {
    return this.packed(256, 0.035, (u, v, o) => {
      o.h = this.fbm(u, v, 5, 6, 140);
      o.a = this.fbm(u, v, 28, 3, 150);
    });
  }

  /** Riak air (RG normal, B tinggi) dan pola buih (A). */
  water() {
    return this.packed(256, 0.075, (u, v, o) => {
      const wu = u + (this.noise(u, v, 4, 160) - 0.5) * 0.12, wv = v + (this.noise(u, v, 4, 161) - 0.5) * 0.12;
      const crest = (cx: number, cy: number, l: number) => { const n = this.noise(wu, wv, cx, l, cy); return n * n * (1.6 - 0.6 * n); };
      o.h = crest(5, 8, 162) * 0.5 + crest(11, 9, 163) * 0.28 + crest(19, 24, 164) * 0.14 + this.noise(u, v, 48, 165) * 0.08;
      const a = this.worley(wu, wv, 9, 170), net = smooth(0.32, 0.02, a.second - a.near), b = this.worley(wu, wv, 23, 180);
      o.a = clamp(net * 0.75 + smooth(0.4, 0.05, b.second - b.near) * 0.45 * this.fbm(u, v, 5, 2, 190) * 2, 0, 1);
    });
  }

  /** Logam mesin: alur bubut melingkar pada normal dan roughness. */
  machined() {
    const S = 256 * CONFIG.graphics.textureScale, height = new Float32Array(S * S), normal = new Uint8Array(S * S * 4), surface = new Uint8Array(S * S * 4);
    for (let y = 0, i = 0; y < S; y++) for (let x = 0; x < S; x++, i++) {
      const groove = this.noise(x / S, y / S, 3, 200, 128), stain = this.fbm(x / S, y / S, 5, 4, 210);
      height[i] = groove;
      surface.set([0, clamp(0.24 + groove * 0.16 + stain * 0.3, 0, 1) * 255, 255, 255], i * 4);
    }
    this.normals(height, normal, S, S, 0.12, true);
    return { normal: this.texture(normal, S, S), surface: this.texture(surface, S, S) };
  }

  /** Cat lambung: panel, baut, dan goresan digambar di canvas, lalu diubah menjadi peta PBR.
      Sumbu x = keliling lambung (0.25 = geladak, 0.75 = lunas), sumbu y = buritan ke haluan. */
  hullPaint() {
    const W = 1024 * CONFIG.graphics.textureScale, H = W, R = this.random, layer = (fill: string) => {
      const c = Object.assign(document.createElement('canvas'), { width: W, height: H }).getContext('2d', { willReadFrequently: true })!;
      c.fillStyle = fill; c.fillRect(0, 0, W, H);
      return c;
    };
    const color = layer('#a7b1b8'), relief = layer('#808080'), rough = layer('#4a4a4a');
    // s = jarak keliling dari garis tengah geladak; digambar simetris kiri dan kanan.
    const sides = (ctx: Ctx, draw: (c: Ctx) => void) => { for (const m of [-1, 1]) for (const shift of [-W, 0, W]) { ctx.save(); ctx.translate(0.25 * W + shift, 0); ctx.scale(m, 1); draw(ctx); ctx.restore(); } };
    const area = (ctx: Ctx, fill: string, s0: number, v0: number, s1: number, v1: number) => { ctx.fillStyle = fill; sides(ctx, c => c.fillRect(s0 * W, v0 * H, (s1 - s0) * W, (v1 - v0) * H)); };
    const line = (points: number[][], width: number = 3) => {
      for (const [ctx, style, w] of [[color, '#20272d', width], [relief, '#202020', width + 1], [rough, '#b0b0b0', width + 1]] as [Ctx, string, number][]) {
        ctx.strokeStyle = style; ctx.lineWidth = w; ctx.lineJoin = 'round';
        sides(ctx, c => { c.beginPath(); points.forEach(([s, v], i) => c[i ? 'lineTo' : 'moveTo'](s * W, v * H)); c.stroke(); });
      }
    };
    for (const [fill, s0, v0, s1, v1] of [['#23292f', 0.285, 0, 0.5, 1], ['#23292f', 0, 0.905, 0.5, 1], ['#2a3138', 0, 0.1, 0.05, 0.37], ['#2a3138', 0.13, 0.42, 0.2, 0.6], ['#0d8f99', 0.272, 0, 0.285, 0.905]] as [string, number, number, number, number][]) area(color, fill, s0, v0, s1, v1);
    area(rough, '#6c6c6c', 0.285, 0, 0.5, 1);
    for (let i = 0; i < 60; i++) { // rona tiap panel sedikit berbeda
      const s = R() * 0.27, v = R() * 0.9;
      area(color, `rgba(${R() < 0.5 ? '255,255,255' : '20,30,40'},${R() * 0.05})`, s, v, s + 0.05 + R() * 0.1, v + 0.04 + R() * 0.12);
    }
    for (const v of [0.06, 0.2, 0.37, 0.52, 0.66, 0.79, 0.905]) line([[0, v], [0.12, v], [0.15, v + 0.012], [0.5, v + 0.012]]);
    line([[0.075, 0], [0.075, 0.2], [0.11, 0.24], [0.11, 0.66], [0.05, 0.79], [0.05, 0.905]]);
    line([[0.2, 0], [0.2, 0.905]]); line([[0.285, 0], [0.285, 1]], 4); line([[0.38, 0], [0.38, 0.8]]);
    for (const [s, v, w, h] of [[0.125, 0.09, 0.05, 0.07], [0.13, 0.42, 0.07, 0.07], [0.215, 0.24, 0.045, 0.09], [0.215, 0.55, 0.04, 0.08], [0.07, 0.69, 0.05, 0.06]])
      line([[s, v], [s + w, v], [s + w, v + h], [s, v + h], [s, v]], 2);
    for (let v = 0.11; v < 0.36; v += 0.018) line([[0, v], [0.04, v]], 4); // kisi pendingin geladak
    for (const v of [0.075, 0.215, 0.385, 0.535, 0.675, 0.805]) for (let s = 0.02; s < 0.28; s += 0.02)
      for (const [ctx, fill] of [[color, '#5a646c'], [relief, '#a8a8a8']] as [Ctx, string][]) { ctx.fillStyle = fill; sides(ctx, c => { c.beginPath(); c.arc(s * W, v * H, 2, 0, TAU); c.fill(); }); }
    for (let i = 0; i < 900; i++) { // goresan halus, sebagian besar searah laju
      const x = R() * W, y = R() * H, a = Math.PI / 2 + (R() - 0.5) * (R() < 0.8 ? 0.35 : 2.5), l = 8 + R() ** 2 * 110, alpha = 0.08 + R() * 0.22;
      for (const [ctx, rgb, k] of [[relief, '40,40,40', 1], [rough, '220,220,220', 1.4], [color, '225,235,240', 0.45]] as [Ctx, string, number][]) {
        ctx.strokeStyle = `rgba(${rgb},${alpha * k})`; ctx.lineWidth = 0.7 + (i % 3) * 0.3;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
      }
    }
    const map = new THREE.CanvasTexture(color.canvas);
    map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = this.anisotropy;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const h = relief.getImageData(0, 0, W, H).data, r = rough.getImageData(0, 0, W, H).data;
    const height = new Float32Array(W * H), normal = new Uint8Array(W * H * 4), surface = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) {
      height[i] = h[i * 4] / 255;
      const smudge = this.fbm((i % W) / W, Math.floor(i / W) / H, 7, 2, 220);
      surface[i * 4 + 1] = clamp(r[i * 4] / 255 + (smudge - 0.5) * 0.28, 0, 1) * 255; surface[i * 4 + 2] = 215; surface[i * 4 + 3] = 255;
    }
    this.normals(height, normal, W, H, 1.6, true);
    return { map, normal: this.texture(normal, W, H), surface: this.texture(surface, W, H) };
  }
}
