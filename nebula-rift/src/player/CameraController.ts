import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { REDUCED_MOTION, clamp, damp } from '../core/math';
import { CameraShakeController } from './CameraShakeController';
import type { RiverPath } from '../world/RiverPath';
import type { TerrainGenerator } from '../world/TerrainGenerator';
import type { Speedboat } from './Speedboat';

export class CameraController {
  path: RiverPath;
  terrain: TerrainGenerator;
  view: THREE.PerspectiveCamera;
  look: THREE.Vector3;
  shake: CameraShakeController;
  lat: number;
  roll: number;
  back: number;
  swing: number;

  constructor(path: RiverPath, terrain: TerrainGenerator) {
    this.path = path; this.terrain = terrain;
    this.view = new THREE.PerspectiveCamera(50, 16 / 9, 0.5, 2000);
    this.look = new THREE.Vector3();
    this.shake = new CameraShakeController();
    this.reset();
  }

  reset() { this.lat = 0; this.roll = 0; this.back = 19; this.swing = 0; this.shake.reset(); }

  /** Lanskap: sudut tegak 50 derajat. Layar yang lebih sempit membuka sudut tegaknya supaya kedua tebing tetap terlihat. */
  resize(aspect: number) {
    this.view.aspect = aspect;
    this.view.fov = clamp(50 + (16 / 9 - aspect) * 16, 50, 66);
    this.view.updateProjectionMatrix();
  }

  update(dt: number, time: number, boat: Speedboat) {
    // Posisi diambil dari jalur di belakang kapal, jadi kamera masuk tikungan sedikit terlambat.
    this.lat = damp(this.lat, boat.lat * 0.86, 3.4, dt);
    this.swing = damp(this.swing, boat.alive ? boat.yaw : 0, 2.6, dt); // pandangan ikut menoleh ke arah belok, sedikit terlambat
    this.back = damp(this.back, 19 + (boat.speed - CONFIG.boatSpeed) * 0.12, 2, dt);
    this.roll = damp(this.roll, REDUCED_MOTION ? 0 : boat.bank * 0.2, 2.6, dt);
    const { path, view } = this;
    path.place(path.advance(boat.z, -this.back), this.lat, 6.6, view.position);
    path.place(path.advance(boat.z, 25), this.lat * 0.8 + this.swing * 16, 1.6, this.look);
    view.position.y = Math.max(view.position.y, this.terrain.height(view.position.x, view.position.z) + 2.5);
    view.lookAt(this.look);
    view.rotateZ(-this.roll);
    this.shake.update(dt, boat.speed);
    this.shake.apply(view);
    view.updateMatrixWorld();
  }
}
