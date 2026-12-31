import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { TAU, clamp, lerp, seededRandom, smooth } from '../core/math';
import type { RiverSample, Valley } from '../core/types';
import type { MaterialLibrary } from './MaterialLibrary';
import type { NoiseGenerator } from './NoiseGenerator';
import type { RiverPath } from './RiverPath';
import type { SnowSystem } from './SnowSystem';

/*
 * TERRAIN GENERATOR: ketinggian, zona, kolom basal, dan batu.
 */
export interface HeightGrid { data: Float32Array; width: number; depth: number; cell: number; x0: number }
export interface InstanceItem { x: number; y: number; z: number; yaw: number; size: number; tall: number; shade: number }

export class TerrainGenerator {
  noise: NoiseGenerator;
  path: RiverPath;
  snow: SnowSystem;
  materials: MaterialLibrary;
  hexagon: THREE.CylinderGeometry;
  pebble: THREE.IcosahedronGeometry;
  boulder: THREE.IcosahedronGeometry;
  offsets: number[];
  _r = {} as RiverSample;
  _v = {} as Valley;

  constructor(noise: NoiseGenerator, path: RiverPath, snow: SnowSystem, materials: MaterialLibrary) {
    this.noise = noise; this.path = path; this.snow = snow; this.materials = materials;
    this.hexagon = new THREE.CylinderGeometry(0.95, 1, 1, 6).translate(0, -0.5, 0).rotateY(Math.PI / 6);
    this.hexagon.setIndex([...this.hexagon.index!.array].slice(0, this.hexagon.groups[2].start)); // alasnya selalu di dalam tanah
    this.hexagon.clearGroups();
    this.pebble = new THREE.IcosahedronGeometry(1, 0);
    this.boulder = new THREE.IcosahedronGeometry(1, CONFIG.graphics.simpleRock ? 1 : 2);
    const p = this.boulder.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { // bongkah: bola yang dipotong bidang-bidang acak
      v.fromBufferAttribute(p, i);
      let cut = 1;
      for (let k = 0; k < 9; k++) {
        const a = k * 2.4, y = 1 - (k + 0.5) / 4.5, r = Math.sqrt(1 - y * y), d = v.x * Math.cos(a) * r + v.y * y + v.z * Math.sin(a) * r;
        if (d > 0.01) cut = Math.min(cut, (0.68 + (k * 0.37 % 0.22)) / d);
      }
      p.setXYZ(i, v.x * cut, v.y * cut, v.z * cut);
    }
    const { columns, halfExtent } = CONFIG.terrain;
    this.offsets = Array.from({ length: columns * 2 + 1 }, (_, i) => {
      const t = i / columns - 1;
      return Math.sign(t) * halfExtent * (0.13 * Math.abs(t) + 0.87 * Math.abs(t) ** 2.6);
    });
  }

  /** Bentuk lembah di satu titik: jarak ke tepi air dan ukuran pantai serta tebing di sana. */
  valley(x: number, z: number, out: Valley = {} as Valley) {
    const river = this.path.sample(z, this._r), dx = x - river.x, side = dx < 0 ? 0 : 1;
    out.half = this.path.halfWidth(z);
    out.edge = Math.abs(dx) * river.cos - out.half; // negatif = di dalam sungai
    out.steep = smooth(-0.22, 0.2, this.noise.sample(side * 900, z, 330, 50)); // 0 = lereng landai, 1 = dinding tebing
    out.beach = 8 + 6 * (1 + this.noise.sample(side * 900, z, 150, 53)) * (1.3 - out.steep * 0.98);
    out.cliffWidth = lerp(62, 15, out.steep);
    out.cliffHeight = lerp(11, 33, out.steep) + 12 * this.noise.sample(side * 900, z, 210, 56);
    return out;
  }

  height(x: number, z: number) {
    const { noise } = this, { weights } = CONFIG.terrain, v = this.valley(x, z, this._v), { edge, beach } = v;
    if (edge < 0) return -6 * (1 - ((edge + v.half) / v.half) ** 2) + noise.sample(x, z, 14, 30) * 0.25 * weights.fine;

    const shore = smooth(0, beach, edge) * 2.1;                                   // tepi sungai dan pantai
    const slope = smooth(beach * 0.6, beach + v.cliffWidth * 0.6, edge);           // lereng berbatu
    const cliff = smooth(beach * 0.8, beach + v.cliffWidth, edge);                 // tebing curam
    const far = clamp((edge - beach - v.cliffWidth * 0.75) / 400, 0, 1), rise = far * far * (3 - 2 * far) * 0.55 + far * 0.45; // gunung

    // Skala besar: massa gunung. Skala menengah: punggungan dan lembah. Skala halus: bebatuan.
    const large = smooth(-0.3, 0.42, noise.fbm(x, z, 560, 2, 1)) * weights.large;
    const medium = noise.ridge(x + noise.sample(x, z, 200, 9) * 30, z, 210, 4, 5) * weights.medium;
    const fine = noise.fbm(x, z, 26, 2, 12) * weights.fine, rubble = edge < 90 ? noise.sample(x, z, 8.5, 18) * weights.fine : 0;

    return shore + cliff * v.cliffHeight
      + cliff * noise.sample(x, z, 75, 16) * 5 * weights.medium
      + rise * (24 + large * 200 + medium * (45 + 100 * large))
      + fine * (0.35 + slope * 2.2 + rise * 8) + rubble * slope * 0.8 * smooth(90, 50, edge);
  }

  /** Peta ketinggian kasar seluruh dunia, bahan bayangan pegunungan jarak jauh. */
  heightGrid() {
    const cell = CONFIG.period / 384, width = 130, depth = 384, x0 = -cell * (width - 1) / 2, data = new Float32Array(width * depth);
    for (let j = 0; j < depth; j++) for (let i = 0; i < width; i++) data[j * width + i] = this.height(x0 + i * cell, j * cell);
    return { data, width, depth, cell, x0 };
  }

  /** Data zona per vertex: [pantai, lumut, tinggi terhadap garis salju]. Detail tepinya dihaluskan di shader.
      Memakai hasil valley() dari height(x, z) yang harus dipanggil tepat sebelumnya. */
  ground(x: number, y: number, z: number, out: Float32Array, at: number) {
    const v = this._v, patch = this.noise.sample(x, z, 70, 22), snow = y - this.snow.line(x, z);
    out[at] = 1 - smooth(v.beach * 0.55, v.beach * 1.5, v.edge);
    out[at + 1] = clamp(0.62 + patch * 0.5, 0, 1) * smooth(-10, -50, snow) * smooth(v.beach * 0.5, v.beach * 1.2, v.edge);
    out[at + 2] = snow;
  }

  /** Permukaan satu chunk. Semua sampel memakai koordinat dunia global. */
  buildChunk(index: number) {
    const { rows } = CONFIG.terrain, width = this.offsets.length, step = CONFIG.chunkLength / rows, z0 = index * CONFIG.chunkLength;
    // Satu baris tambahan di kedua ujung agar normal di batas chunk sama dengan tetangganya.
    const total = (rows + 3) * width, position = new Float32Array(total * 3), zones = new Float32Array(total * 3), all: number[] = [], inner: number[] = [];
    for (let r = 0; r < rows + 3; r++) {
      const z = z0 + (r - 1) * step, river = this.path.sample(z);
      for (let c = 0; c < width; c++) {
        const i = r * width + c, x = river.x + this.offsets[c], y = this.height(x, z);
        position[i * 3] = x; position[i * 3 + 1] = y; position[i * 3 + 2] = z;
        this.ground(x, y, z, zones, i * 3);
        if (r < rows + 2 && c < width - 1) {
          const quad = (r + c) % 2 ? [i, i + width, i + 1, i + 1, i + width, i + width + 1] : [i, i + width, i + width + 1, i, i + width + 1, i + 1];
          all.push(...quad);
          if (r >= 1 && r <= rows) inner.push(...quad);
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('aGround', new THREE.BufferAttribute(zones, 3));
    geometry.setIndex(all);
    geometry.computeVertexNormals();
    geometry.setIndex(inner);
    geometry.userData.fine = geometry.index; geometry.userData.coarse = new THREE.Uint16BufferAttribute(TerrainGenerator.coarse(rows, width), 1);
    const mesh = new THREE.Mesh(geometry, this.materials.rock);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  /** Indeks setengah resolusi atas vertex yang sama, seperempat jumlah segitiga. Baris paling tepi tetap memakai semua vertex,
      jadi sambungan dengan chunk tetangga yang rinci tidak retak. */
  static coarse(rows: number, width: number) {
    const out: number[] = [];
    for (let r = 1; r <= rows; r += 2) for (let c = 0; c < width - 1; c += 2) {
      const a = r * width + c, b = a + 2, d = a + 2 * width, e = d + 2;
      if (r === 1) out.push(a, d, a + 1, a + 1, d, e, a + 1, e, b);
      else if (r === rows - 1) out.push(a, d, d + 1, a, d + 1, b, b, d + 1, e);
      else out.push(a, d, b, b, d, e);
    }
    return out;
  }

  /** Kolom basal segi enam: menempel di dinding tebing, tingginya mengikuti terrain di belakangnya. */
  buildColumns(index: number) {
    const SPACING = 3.2, perChunk = CONFIG.chunkLength / SPACING, items: InstanceItem[] = [], v = {} as Valley, river = {} as RiverSample;
    const random = seededRandom(CONFIG.seed * 1000 + index);
    for (let i = 0; i < perChunk; i++) for (const side of [-1, 1]) for (let row = 0; row < 7; row++) {
      const chance = random(), shade = random(), z = index * CONFIG.chunkLength + (i + (row % 2) / 2) * SPACING;
      this.path.sample(z, river);
      this.valley(river.x + side * 50, z, v);
      const cluster = v.steep + this.noise.sample(side * 400, z, 48, 60) * 0.5;
      if (cluster < 0.55 || (row === 0 && chance < 0.35)) continue;
      const at = (edge: number) => river.x + side * (v.half + edge) / river.cos, edge = v.beach * 0.95 + row * 2.75;
      const top = this.height(at(edge + 5.5), z) + (chance - 0.4) * 3.4 - (row === 0 ? 2 + shade * 5 : 0);
      const base = this.height(at(edge - 2.5), z) - 2.5;
      if (top - base < 2.5) continue;
      items.push({ x: at(edge), y: top, z, yaw: Math.atan(river.slope), size: 1.96 / Math.sqrt(river.cos), tall: top - base, shade: 0.6 + shade * 0.85 });
    }
    return this.instances(this.hexagon, items, true, this.materials.column);
  }

  /** Batu lepas di pantai dan air dangkal: bongkah besar rinci, kerikil sederhana. */
  buildRocks(index: number) {
    const random = seededRandom(CONFIG.seed * 2000 + index), big: InstanceItem[] = [], small: InstanceItem[] = [], v = {} as Valley;
    for (let i = 0; i < CONFIG.graphics.rocks; i++) {
      const z = (index + random()) * CONFIG.chunkLength, side = random() < 0.5 ? -1 : 1, river = this.path.sample(z);
      this.valley(river.x + side * 50, z, v);
      const edge = lerp(-1.8, v.beach + 4, random()), x = river.x + side * (v.half + edge) / river.cos, size = 0.2 + random() ** 5 * 2.6;
      (size > 0.75 ? big : small).push({ x, y: this.height(x, z) + size * 0.12, z, yaw: random() * TAU, size, tall: size * (0.55 + random() * 0.4), shade: 0.8 + random() * 0.7 });
    }
    return [this.instances(this.boulder, big), this.instances(this.pebble, small, false)];
  }

  instances(geometry: THREE.BufferGeometry, items: InstanceItem[], shadow: boolean = true, material: THREE.Material = this.materials.stone) {
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length)), o = new THREE.Object3D(), c = new THREE.Color();
    mesh.count = items.length;
    items.forEach((t, i) => {
      o.position.set(t.x, t.y, t.z); o.rotation.y = t.yaw; o.scale.set(t.size, t.tall, t.size);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, c.setScalar(t.shade));
    });
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    return mesh;
  }
}
