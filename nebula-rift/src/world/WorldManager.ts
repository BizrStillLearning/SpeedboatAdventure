import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { REFLECTED } from '../core/geometry';
import { breathe, mod } from '../core/math';
import { SnowSystem } from './SnowSystem';
import { TerrainGenerator } from './TerrainGenerator';
import { VegetationSystem } from './VegetationSystem';
import { WaterSystem } from './WaterSystem';
import type { Speedboat } from '../player/Speedboat';
import type { MaterialLibrary } from './MaterialLibrary';
import type { NoiseGenerator } from './NoiseGenerator';
import type { RiverPath } from './RiverPath';
import type { Tree } from './VegetationSystem';

/*
 * WORLD MANAGER: membangun chunk dan mendaur ulangnya.
 */
export interface Chunk { group: THREE.Group; ground: THREE.Mesh; trees: Tree[]; solids: THREE.Mesh[] }

export class WorldManager {
  scene: THREE.Scene<THREE.Object3DEventMap>;
  count: number;
  snow: SnowSystem;
  terrain: TerrainGenerator;
  water: WaterSystem;
  vegetation: VegetationSystem;
  chunks: Chunk[];
  coarseFrom = CONFIG.graphics.coarseFrom; // chunk ke berapa di depan yang mulai memakai terrain kasar

  constructor(scene: THREE.Scene, noise: NoiseGenerator, path: RiverPath, materials: MaterialLibrary) {
    this.scene = scene;
    this.count = CONFIG.period / CONFIG.chunkLength;
    this.snow = new SnowSystem(noise);
    this.terrain = new TerrainGenerator(noise, path, this.snow, materials);
    this.water = new WaterSystem(path, this.terrain, materials.waterMap);
    this.vegetation = new VegetationSystem(this.terrain, noise, this.snow, materials.foliage);
    this.chunks = [];
  }

  /** Bangun semua chunk; browser diberi napas di antaranya agar halaman tetap responsif. */
  async load(onProgress: (done: number) => void) {
    for (let i = this.chunks.length; i < this.count; i++) {
      this.chunks.push(this.buildChunk(i));
      if (i % 4 === 3) { onProgress((i + 1) / this.count); await breathe(); }
    }
  }

  buildChunk(index: number) {
    const group = new THREE.Group(), ground = this.terrain.buildChunk(index), columns = this.terrain.buildColumns(index), trees = this.vegetation.buildChunk(index, ground);
    ground.layers.enable(REFLECTED); columns.layers.enable(REFLECTED);
    group.add(ground, columns, ...this.terrain.buildRocks(index), this.water.buildChunk(index), ...trees.flatMap(t => [t.near, t.far]));
    group.visible = false;
    this.scene.add(group);
    return { group, ground, trees, solids: [ground, columns] };
  }

  /** Aktifkan chunk di sekitar kamera. Chunk yang tertinggal dipakai lagi satu periode di depan. */
  update(time: number, boat: Speedboat, camera: THREE.PerspectiveCamera) {
    const z = camera.position.z - 30, first = Math.floor(z / CONFIG.chunkLength);
    for (const c of this.chunks) c.group.visible = false;
    for (let k = first; k <= first + CONFIG.chunksAhead; k++) {
      const c = this.chunks[mod(k, this.count)];
      c.group.visible = true;
      c.group.position.z = Math.floor(k / this.count) * CONFIG.period;
      const { geometry } = c.ground, detail = k - first >= this.coarseFrom ? geometry.userData.coarse : geometry.userData.fine;
      if (geometry.index !== detail) geometry.setIndex(detail);
      for (const mesh of c.solids) mesh.castShadow = k - first <= 2; // sisanya ditangani peta bayangan pegunungan
      for (const mesh of c.group.children) mesh.renderOrder = k - first; // depan ke belakang: piksel tertutup tidak dihitung
      this.vegetation.updateLod(c.trees, Math.max(0, k * CONFIG.chunkLength - z));
    }
    this.water.update(time, boat);
  }
}
