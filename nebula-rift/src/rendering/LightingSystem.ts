import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { REFLECTED } from '../core/geometry';
import { clamp, lerp, mod } from '../core/math';
import { AtmosphericScattering } from './AtmosphericScattering';
import { ScreenPass } from './ScreenPass';
import { SkyRenderer } from './SkyRenderer';
import type { Speedboat } from '../player/Speedboat';
import type { RiverPath } from '../world/RiverPath';
import type { HeightGrid } from '../world/TerrainGenerator';

/*
 * LIGHTING SYSTEM: matahari, ambien, bayangan dekat dan jauh, pantulan dinamis.
 */
export class LightingSystem {
  scene: THREE.Scene<THREE.Object3DEventMap>;
  renderer: THREE.WebGLRenderer;
  path: RiverPath;
  frame: number;
  shadowInterval = 1;
  ticks = 0;
  interval: number;
  atmosphere: AtmosphericScattering;
  sky: SkyRenderer;
  sunRight: THREE.Vector3;
  sunUp: THREE.Vector3;
  direction: THREE.Vector3;
  ambient: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  grid: HeightGrid;
  shadowTops: Uint16Array;
  cubeTarget: THREE.WebGLCubeRenderTarget;
  cube: THREE.CubeCamera;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, path: RiverPath) {
    this.scene = scene; this.renderer = renderer; this.path = path;
    this.frame = 0;
    this.interval = 2; // satu sisi cube digambar tiap `interval` frame; 0 = berhenti memperbarui
    this.atmosphere = new AtmosphericScattering();
    this.sky = new SkyRenderer(scene);
    scene.fog = new THREE.Fog(0, 200, CONFIG.viewDistance); // hanya untuk material dasar; material PBR memakai aerialPerspective
    this.sunRight = new THREE.Vector3(); this.sunUp = new THREE.Vector3();
    this.buildLights();
    this.buildReflection();
    this.setSun(CONFIG.sun, CONFIG.atmosphere);
  }

  /** Ubah matahari atau atmosfer: langit, warna cahaya, environment, dan bayangan pegunungan ikut dihitung ulang. */
  setSun(sun: typeof CONFIG.sun, parameters: typeof CONFIG.atmosphere) {
    this.atmosphere.update(sun, parameters);
    const direction = this.direction = AtmosphericScattering.UNIFORMS.uSunDir.value, { sunColor, ambientColor } = this.atmosphere;
    this.sun.color.copy(sunColor); this.sun.intensity = CONFIG.sun.intensity;
    this.ambient.color.copy(ambientColor); this.ambient.groundColor.copy(ambientColor).multiplyScalar(0.45);
    this.ambient.intensity = CONFIG.sun.ambient * (ScreenPass.environment ? 1 : 2.4); // tanpa environment map, semua cahaya langit datang dari sini
    (this.scene.fog as THREE.Fog).color.copy(ambientColor).lerp(sunColor, 0.25);
    this.sunRight.set(0, 1, 0).cross(direction).normalize();
    this.sunUp.copy(direction).cross(this.sunRight);
    this.sky.buildEnvironment(this.renderer);
    if (this.grid) this.bakeTerrainShadow();
  }

  buildLights() {
    this.ambient = new THREE.HemisphereLight();
    const sun = this.sun = new THREE.DirectionalLight();
    this.ambient.layers.enable(REFLECTED); sun.layers.enable(REFLECTED);
    sun.castShadow = CONFIG.graphics.shadowMap > 0;
    sun.shadow.mapSize.setScalar(CONFIG.graphics.shadowMap || 1);
    // Matahari rendah: kotak bayangan setinggi 150 m membentang ratusan meter di permukaan tanah.
    Object.assign(sun.shadow.camera, { left: -100, right: 100, top: 105, bottom: -45, near: 1, far: 1500 });
    sun.shadow.bias = -0.00012;
    sun.shadow.normalBias = 0.45;
    this.scene.add(this.ambient, sun, sun.target);
  }

  /** Bayangan jarak jauh. Untuk tiap titik peta: ketinggian minimum agar matahari tidak terhalang gunung.
      Menutup seluruh dunia dengan satu tekstur kecil, melengkapi shadow map yang hanya mencakup area dekat. */
  bakeTerrainShadow(grid: HeightGrid = this.grid) {
    this.grid = grid;
    const { data, width, depth, cell, x0 } = grid, { direction } = this, flat = Math.hypot(direction.x, direction.z), rise = direction.y / flat;
    const sx = direction.x / flat / cell, sz = direction.z / flat / cell, out = new Uint16Array(width * depth);
    let highest = 0;
    for (const h of data) highest = Math.max(highest, h);
    for (let j = 0; j < depth; j++) for (let i = 0; i < width; i++) {
      let top = -100;
      for (let t = cell * 2; highest - t * rise > top; t = t * 1.03 + cell * 0.6) {
        const x = clamp(i + sx * t, 0, width - 1.001), z = mod(j + sz * t, depth), xi = Math.floor(x), zi = Math.floor(z) % depth, zn = (zi + 1) % depth, fx = x - xi, fz = z - Math.floor(z);
        const h = lerp(lerp(data[zi * width + xi], data[zi * width + xi + 1], fx), lerp(data[zn * width + xi], data[zn * width + xi + 1], fx), fz);
        if (h - t * rise > top) top = h - t * rise;
      }
      out[j * width + i] = THREE.DataUtils.toHalfFloat(top);
    }
    const U = AtmosphericScattering.UNIFORMS, texture = new THREE.DataTexture(out, width, depth, THREE.RedFormat, THREE.HalfFloatType);
    texture.minFilter = texture.magFilter = THREE.LinearFilter;
    texture.wrapT = THREE.RepeatWrapping; // periodik searah sungai, sama seperti terrain
    texture.needsUpdate = true;
    U.tTerrainShadow.value?.dispose();
    U.tTerrainShadow.value = texture;
    U.uTerrainArea.value.set(x0 - cell / 2, width * cell, -cell / 2, depth * cell);
    this.shadowTops = out;
  }

  /** CubeCamera di posisi kapal: merekam langit, terrain, dan tebing (layer REFLECTED). */
  buildReflection() {
    const size = ScreenPass.hdr ? CONFIG.graphics.reflection : 0;
    if (!size) return;
    this.cubeTarget = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType });
    this.cube = new THREE.CubeCamera(1, 1600, this.cubeTarget);
    this.cube.layers.set(REFLECTED);
    this.scene.add(this.cube);
  }

  /** 0 = sesuai profil, 1 = peta setengah ukuran, 2 = seperempat dan digambar dua frame sekali. */
  setShadowLevel(level: number) {
    const { shadow } = this.sun;
    if (!this.sun.castShadow) return;
    shadow.mapSize.setScalar(CONFIG.graphics.shadowMap >> level);
    shadow.map?.dispose(); shadow.map = null; // dibuat ulang dengan ukuran baru pada frame berikutnya
    this.shadowInterval = level > 1 ? 2 : 1;
    this.renderer.shadowMap.autoUpdate = this.shadowInterval === 1;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Setelah pantulan, tepat sebelum scene utama digambar. */
  beforeRender() { if (this.shadowInterval > 1 && this.ticks++ % this.shadowInterval === 0) this.renderer.shadowMap.needsUpdate = true; }

  captureAll(boat: Speedboat) {
    if (!this.cube) return;
    this.cube.position.copy(boat.position).y = 5;
    this.sky.disk.value = 0;
    this.cube.update(this.renderer, this.scene);
    this.sky.disk.value = 1;
  }

  /** Satu sisi cube per giliran, jadi biayanya tersebar dan tidak menyebabkan frame tersendat. */
  updateReflection(boat: Speedboat) {
    if (!this.cube || !this.interval || ++this.frame % this.interval) return;
    const { renderer } = this, face = (this.frame / this.interval) % 6;
    if (face === 0) { this.cube.position.copy(boat.position).y = 5; this.cube.updateMatrixWorld(); }
    renderer.shadowMap.autoUpdate = false;
    this.sky.disk.value = 0;
    renderer.setRenderTarget(this.cubeTarget, face);
    renderer.render(this.scene, this.cube.children[face] as THREE.Camera);
    renderer.setRenderTarget(null);
    this.sky.disk.value = 1;
    renderer.shadowMap.autoUpdate = this.shadowInterval === 1;
    if (face === 5) this.cubeTarget.texture.needsPMREMUpdate = true;
  }

  update(boat: Speedboat, camera: THREE.PerspectiveCamera) {
    this.sky.mesh.position.copy(camera.position);
    // Bayangan mengikuti kapal, dibulatkan ke ukuran texel supaya tepinya tidak bergetar.
    const center = this.path.place(boat.z + 105, 0, 0, this.sun.target.position), tx = 200 / this.sun.shadow.mapSize.x, ty = 150 / this.sun.shadow.mapSize.y;
    const a = center.dot(this.sunRight), b = center.dot(this.sunUp);
    center.addScaledVector(this.sunRight, Math.round(a / tx) * tx - a).addScaledVector(this.sunUp, Math.round(b / ty) * ty - b);
    this.sun.position.copy(center).addScaledVector(this.direction, 1100);
  }
}
