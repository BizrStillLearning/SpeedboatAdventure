import * as THREE from 'three';
import type { Valley } from '../core/types';
import { CONFIG } from '../core/config';
import { merge, part } from '../core/geometry';
import { TAU, clamp, lerp, seededRandom, smooth } from '../core/math';
import type { NoiseGenerator } from './NoiseGenerator';
import type { SnowSystem } from './SnowSystem';
import type { TerrainGenerator } from './TerrainGenerator';

/*
 * VEGETATION SYSTEM: pohon per chunk, disaring zona, dua tingkat detail.
 */
export interface Tree { near: THREE.InstancedMesh; far: THREE.InstancedMesh; count: number }

export class VegetationSystem {
  terrain: TerrainGenerator;
  noise: NoiseGenerator;
  snow: SnowSystem;
  material: THREE.Material<THREE.MaterialEventMap>;
  total: number;
  densityScale: number;
  species: { near: THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>; far: THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>; }[];

  constructor(terrain: TerrainGenerator, noise: NoiseGenerator, snow: SnowSystem, material: THREE.Material) {
    this.terrain = terrain; this.noise = noise; this.snow = snow; this.material = material;
    this.total = 0;
    this.densityScale = 1; // diturunkan otomatis pada perangkat lambat
    const trunk = part(new THREE.CylinderGeometry(0.02, 0.035, 0.3, 3, 1, true), 0x33291f, [0, 0.13, 0]);
    // Tajuk bergerigi: kerucut dengan radius selang-seling, gelap di pangkal dan terang di ujung dahan.
    const tier = (radius: number, height: number, y: number, points: number, turn: number, dark: number, light: number) => {
      const g = new THREE.ConeGeometry(radius, height, points * 2, 1, true), a = g.attributes.position;
      for (let i = 0; i < a.count; i++) {
        const notch = Math.round(Math.atan2(a.getX(i), a.getZ(i)) / Math.PI * points) % 2 !== 0, low = a.getY(i) < 0;
        if (low && notch) a.setXYZ(i, a.getX(i) * 0.62, a.getY(i) + height * 0.16, a.getZ(i) * 0.62);
      }
      g.computeVertexNormals();
      const out = part(g, dark, [0, y, 0], [0, turn, 0]), p = out.attributes.position, c = new THREE.Color(), d = new THREE.Color(dark), l = new THREE.Color(light);
      for (let i = 0; i < p.count; i++) c.lerpColors(d, l, clamp(Math.hypot(p.getX(i), p.getZ(i)) / radius, 0, 1)).toArray(out.attributes.color.array, i * 3);
      return out;
    };
    const spruce = [0x1b2a1f, 0x41583a] as const, pine = [0x18261f, 0x35503c] as const, birch = [0x39431f, 0x6d7440];
    const far = (r: number, h: number, y: number, color: number) => part(new THREE.ConeGeometry(r, h, 3, 1, true), color, [0, y, 0]);
    // Tinggi model = 1. Tiap jenis: versi dekat dan versi jauh yang jauh lebih ringan.
    this.species = [
      { near: merge([trunk, tier(0.23, 0.42, 0.36, 4, 0, ...spruce), tier(0.18, 0.36, 0.57, 4, 0.6, ...spruce), tier(0.115, 0.32, 0.8, 3, 0.2, ...spruce)]), far: far(0.2, 0.9, 0.55, 0x2f422e) },
      { near: merge([trunk, tier(0.15, 0.5, 0.42, 4, 0, ...pine), tier(0.11, 0.46, 0.74, 4, 0.5, ...pine)]), far: far(0.135, 0.9, 0.55, 0x283d30) },
      { near: merge([trunk, part(new THREE.IcosahedronGeometry(0.27, 0).scale(1, 1.25, 1), birch[1], [0, 0.6, 0]), part(new THREE.IcosahedronGeometry(0.2, 0), birch[0], [0.14, 0.42, 0.06])]), far: part(new THREE.TetrahedronGeometry(0.38), 0x545c33, [0, 0.5, 0]) },
    ];
  }

  /** Titik diambil di dalam segitiga terrain, sehingga pohon tepat menapak permukaan. */
  buildChunk(index: number, ground: THREE.Mesh) {
    const random = seededRandom(CONFIG.seed * 3000 + index), { position, normal } = ground.geometry.attributes, tris = ground.geometry.userData.fine as THREE.BufferAttribute;
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), o = new THREE.Object3D(), v = {} as Valley;
    const buckets = this.species.map(() => ({ matrix: [] as number[], color: [] as number[] })), triangles = tris.count / 3, wanted = CONFIG.treesPerChunk;
    let placed = 0;
    for (let tries = 0; tries < wanted * 8 && placed < wanted; tries++) {
      const t = Math.floor(random() * triangles) * 3, i = tris.getX(t), j = tris.getX(t + 1), k = tris.getX(t + 2);
      let p = random(), q = random();
      if (p + q > 1) { p = 1 - p; q = 1 - q; }
      if (Math.min(normal.getY(i), normal.getY(j), normal.getY(k)) < 0.78) continue; // terlalu curam
      a.fromBufferAttribute(position, i); b.fromBufferAttribute(position, j).sub(a); c.fromBufferAttribute(position, k).sub(a);
      a.addScaledVector(b, p).addScaledVector(c, q);
      if (b.cross(c).normalize().y < 0.78 || !this.snow.allowsTrees(a.x, a.y, a.z)) continue;
      this.terrain.valley(a.x, a.z, v);
      if (v.edge < v.beach + 3) continue; // sungai dan pantai
      // Hutan bergerombol mengikuti noise, menipis di ketinggian.
      if (random() > smooth(-0.3, 0.35, this.noise.fbm(a.x, a.z, 95, 2, 70)) * (1.1 - a.y / 130) + 0.03) continue;
      const pick = random(), s = pick < 0.55 ? 0 : pick < 0.88 ? 1 : 2, tall = lerp(2.6, 8, random() ** 1.6) * (s === 2 ? 0.6 : 1), shade = lerp(0.6, 1.25, random());
      o.position.copy(a); o.position.y -= 0.12;
      o.rotation.set((random() - 0.5) * 0.1, random() * TAU, (random() - 0.5) * 0.1);
      o.scale.set(tall * lerp(0.8, 1.25, random()), tall, tall * lerp(0.8, 1.25, random()));
      o.updateMatrix();
      buckets[s].matrix.push(...o.matrix.elements);
      buckets[s].color.push(shade * lerp(0.9, 1.15, random()), shade, shade * 0.95);
      placed++;
    }
    this.total += placed;
    return buckets.map(({ matrix, color }, s) => {
      const count = matrix.length / 16, near = new THREE.InstancedMesh(this.species[s].near, this.material, count), far = new THREE.InstancedMesh(this.species[s].far, this.material, count);
      near.instanceMatrix = far.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(matrix), 16); // data instance dipakai bersama
      near.instanceColor = far.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(color), 3);
      near.castShadow = near.receiveShadow = true;
      near.computeBoundingSphere(); far.computeBoundingSphere();
      return { near, far, count };
    });
  }

  /** ahead = jarak dari kamera ke sisi terdekat chunk. Urutan instance acak, jadi memotong `count` menipiskan merata. */
  updateLod(trees: Tree[], ahead: number) {
    const density = lerp(1, 0.4, smooth(120, 850, ahead)) * this.densityScale;
    for (const t of trees) {
      t.near.visible = ahead < 75;
      t.far.visible = !t.near.visible;
      t.far.castShadow = ahead < 230; // bayangan panjang tetap ada saat pohon berganti ke model jauh
      t.near.count = Math.ceil(t.count * this.densityScale);
      t.far.count = Math.ceil(t.count * density);
    }
  }
}
