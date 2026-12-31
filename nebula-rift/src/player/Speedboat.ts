import * as THREE from 'three';
import { COLOR, CONFIG } from '../core/config';
import { REFLECTED, box, cylinder, merge, part } from '../core/geometry';
import { TAU, clamp, damp, lerp, smooth } from '../core/math';
import { WaterSystem } from '../world/WaterSystem';
import type { Triple } from '../core/types';
import type { MaterialLibrary } from '../world/MaterialLibrary';
import type { RiverPath } from '../world/RiverPath';

/*
 * SPEEDBOAT: model procedural (haluan ke +Z) dan geraknya.
 */
export class Speedboat {
  path: RiverPath;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  previous: { z: number; lat: number; };
  wake: Float32Array;
  group: THREE.Group<THREE.Object3DEventMap>;
  z: number;
  lat: number;
  latSpeed: number;
  bank: number;
  speed: number;
  distance: number;
  yaw: number;
  steer: number;
  surge: number;
  ruin: number;
  alive: boolean;
  engineLight: THREE.PointLight;
  spin: number;

  constructor(scene: THREE.Scene, path: RiverPath, materials: MaterialLibrary) {
    this.path = path;
    this.position = new THREE.Vector3();
    this.velocity = new THREE.Vector3(); this.previous = { z: 0, lat: 0 };
    this.wake = new Float32Array(128); // riwayat lat per satuan z
    this.group = this.buildModel(materials);
    this.group.rotation.order = 'YXZ';
    scene.add(this.group);
    this.reset();
  }

  reset() {
    this.z = 40; this.lat = 0; this.latSpeed = 0; this.bank = 0; this.speed = CONFIG.boatSpeed * 0.5; this.distance = 0;
    this.yaw = 0; this.steer = 0; this.surge = 0; this.ruin = 0; this.alive = true; // yaw = arah haluan terhadap sungai
    this.previous.z = this.z; this.previous.lat = 0;
    this.group.visible = true;
    this.wake.fill(0);
  }

  /** Lambung melengkung: penampang [z, setengah lebar, geladak, lunas] dihaluskan dengan Catmull-Rom.
      UV: u mengelilingi lambung (0.25 = geladak), v dari buritan ke haluan. */
  static hullGeometry(sections: number[][], colorOf: ((x: number, y: number, z: number) => number) | null = null) {
    const RING = 36, STEPS = 8, position: number[] = [], index: number[] = [], uv: number[] = [], last = sections.length - 1, rows = last * STEPS;
    const spline = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3);
    const corner = (s: number, p: number) => { index.push(s * RING + p % RING); uv.push(p / RING, s / rows); };
    for (let s = 0; s <= rows; s++) {
      const i = Math.min(last - 1, Math.floor(s / STEPS)), t = s / STEPS - i, at = (k: number) => sections[clamp(k, 0, last)];
      const [z, w, deck, keel] = [0, 1, 2, 3].map(k => spline(at(i - 1)[k], at(i)[k], at(i + 1)[k], at(i + 2)[k], t)), chine = lerp(keel, deck, 0.62);
      for (let p = 0; p < RING; p++) {
        const c = Math.cos(p / RING * TAU), v = Math.sin(p / RING * TAU);
        // Atas membulat, bawah berbentuk V.
        position.push(Math.sign(c) * Math.abs(c) ** 0.8 * w, v >= 0 ? chine + (deck - chine) * v ** 0.85 : chine - (chine - keel) * (1 - Math.abs(c) ** 0.8), z);
        if (s < rows) { corner(s, p); corner(s, p + 1); corner(s + 1, p); corner(s, p + 1); corner(s + 1, p + 1); corner(s + 1, p); }
        else if (p > 0 && p < RING - 1) { corner(s, 0); corner(s, p); corner(s, p + 1); }
        if (s === 0 && p > 0 && p < RING - 1) { corner(0, 0); corner(0, p + 1); corner(0, p); }
      }
    }
    let g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setIndex(index);
    g.computeVertexNormals();
    g = g.toNonIndexed().setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (!colorOf) return g;
    const a = g.attributes.position, colors = new Float32Array(a.count * 3), tint = new THREE.Color();
    for (let i = 0; i < a.count; i += 3) {
      const mid = (k: number) => (a.getComponent(i, k) + a.getComponent(i + 1, k) + a.getComponent(i + 2, k)) / 3;
      tint.set(colorOf(mid(0), mid(1), mid(2)));
      for (let k = 0; k < 3; k++) tint.toArray(colors, (i + k) * 3);
    }
    return g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }

  buildModel(materials: MaterialLibrary) {
    const { silver, graphite, engine, steel, bronze } = COLOR, along: Triple = [Math.PI / 2, 0, 0], trim = [], metal = [], glow = [];
    const hull = Speedboat.hullGeometry([[-5.2, 0.7, 0.86, 0.12], [-3.8, 1.05, 1.06, -0.28], [-1, 1.18, 1.12, -0.5], [2.4, 0.86, 0.98, -0.38], [5.4, 0.4, 0.8, 0.05], [8.2, 0.03, 0.6, 0.54]]);
    trim.push(
      part(box(0.62, 0.5, 0.3), graphite, [0, 1.2, -0.75], [-0.25, 0, 0]), part(new THREE.SphereGeometry(0.21, 14, 10), silver, [0, 1.38, -0.35]), // kursi dan helm
      part(new THREE.TorusGeometry(1, 0.045, 8, 40).scale(0.57, 1.98, 1), graphite, [0, 1.02, 0.35], [Math.PI / 2 - 0.03, 0, 0]),               // bingkai kanopi
      part(cylinder(0.02, 0.03, 0.9, 6), graphite, [0, 1.45, -3.1], [-0.5, 0, 0]));
    metal.push(part(cylinder(0.24, 0.3, 0.5, 18), steel, [0, 0.42, -5.35], along), part(new THREE.TorusGeometry(0.3, 0.05, 8, 20), bronze, [0, 0.42, -5.55])); // pendorong tengah
    glow.push(part(cylinder(0.2, 0.2, 0.03, 16), 0x0a7c8c, [0, 0.42, -5.61], along));
    const plate = (points: number[][], depth: number, bevel: boolean) => new THREE.ExtrudeGeometry(new THREE.Shape(points.map(p => new THREE.Vector2(...p))),
      { depth, bevelEnabled: bevel, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }).rotateY(-Math.PI / 2);
    const fin = plate([[-1.6, 0], [0.9, 0], [-1.2, 1.3], [-2.1, 1.4]], 0.08, true), wing = plate([[-1.6, 0], [2.8, 0], [-0.6, 1.3], [-1.6, 1.3]], 0.1, true);
    for (const side of [-1, 1]) {
      const x = side * 1.68, y = 0.74, ring = (r: number, thick: number, color: number, z: number) => metal.push(part(new THREE.TorusGeometry(r, thick, 8, 28), color, [x, y, z]));
      trim.push(
        part(fin.clone(), graphite, [side * 1.68, 1.02, -3.6], [0, 0, side * -0.42]), part(wing.clone(), silver, [side * 0.85, 0.58, -1.9], [0, 0, side * -1.45]),
        part(cylinder(0.42, 0.42, 1.1, 24), silver, [x, y, -2.25], along));
      // Mesin: saluran masuk, badan bubut, sirip pendingin, sambungan, nosel dengan warna panas.
      metal.push(
        part(cylinder(0.4, 0.33, 2.3, 24), steel, [x, y, -3.95], along), part(cylinder(0.31, 0.31, 0.1, 20), 0x20262b, [x, y, -1.72], along),
        part(new THREE.ConeGeometry(0.15, 0.6, 16), steel, [x, y, -1.45], along), part(cylinder(0.34, 0.42, 0.42, 24), bronze, [x, y, -5.25], along),
        part(cylinder(0.42, 0.38, 0.4, 24), 0x4d5a70, [x, y, -5.62], along),
        part(cylinder(0.055, 0.075, 2.2, 12), steel, [side * 1.42, 0.52, 0.7], along), part(cylinder(0.1, 0.1, 0.45, 12), 0x2b3238, [side * 1.42, 0.52, 1.5], along),
        part(cylinder(0.05, 0.05, 1.1, 8), steel, [side * 1.22, 0.92, -3.7], [0, 0, Math.PI / 2 + side * 0.25]), part(cylinder(0.05, 0.05, 1.1, 8), steel, [side * 1.22, 0.92, -4.3], [0, 0, Math.PI / 2 + side * 0.25]),
        part(cylinder(0.04, 0.04, 1.9, 8), bronze, [side * 1.68 - side * 0.3, 1.07, -3.9], along));
      ring(0.4, 0.065, steel, -1.7); ring(0.425, 0.03, 0x20262b, -2.82); ring(0.4, 0.045, bronze, -5.03);
      for (let k = 0; k < 6; k++) ring(0.4 - k * 0.006, 0.028, 0x707b84, -3.1 - k * 0.2);
      glow.push(
        part(cylinder(0.33, 0.33, 0.04, 20), 0x0a7c8c, [x, y, -5.8], along), part(cylinder(0.19, 0.19, 0.05, 16), 0x3fdcff, [x, y, -5.82], along),
        part(new THREE.TorusGeometry(0.405, 0.022, 6, 28), engine, [x, y, -4.62]), part(box(0.05, 0.05, 0.85), engine, [side * 2.23, 2.33, -5.25], [0.11, 0, side * -0.42]));
    }
    const group = new THREE.Group(), add = (geometry: THREE.BufferGeometry, material: THREE.Material, shadow: boolean = true) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = shadow;
      group.add(mesh);
    };
    add(hull, materials.hull); add(merge(trim), materials.trim); add(merge(metal), materials.metal); add(merge(glow), materials.glow, false);
    add(new THREE.SphereGeometry(1, 32, 18).scale(0.55, 0.5, 1.95).translate(0, 1.0, 0.35), materials.glass, false);
    this.engineLight = new THREE.PointLight(COLOR.engine, 1.1, 12, 1.8);
    this.engineLight.visible = CONFIG.graphics.pointLights;
    this.engineLight.position.set(0, 0.9, -7.2);
    this.engineLight.layers.enable(REFLECTED);
    group.add(this.engineLight);
    return group;
  }

  /** Maju menurut kecepatan dan arah haluan, lalu miringkan lambung menurut kemudi, tikungan, percepatan, dan ombak. */
  move(dt: number, time: number) {
    const { path } = this, from = Math.floor(this.z), { curve } = path.sample(this.z);
    this.latSpeed = this.speed * Math.sin(this.yaw);
    this.z = path.advance(this.z, this.speed * Math.cos(this.yaw) * dt);
    this.lat += this.latSpeed * dt;
    this.distance += this.speed * dt;
    for (let i = from; i <= Math.floor(this.z); i++) this.wake[i & 127] = this.lat;
    this.bank = damp(this.bank, clamp(-curve * 30 - this.steer * 0.42 - this.latSpeed * 0.006, -0.62, 0.62), 5, dt);
    path.place(this.z, this.lat, 0, this.position);
    const bow = WaterSystem.height(this.position.x, this.z + 4, time), stern = WaterSystem.height(this.position.x, this.z - 3, time), heading = path.heading(this.z) + this.yaw;
    this.position.y = (bow + stern) / 2 + 0.18 + Math.abs(this.bank) * 0.45;
    this.velocity.set(Math.sin(heading) * this.speed, 0, Math.cos(heading) * this.speed);
    this.group.position.copy(this.position);
    this.group.rotation.set(-0.05 - (bow - stern) / 7 * 0.7 - this.surge * 0.0035, heading + this.steer * 0.1 + curve * 6, this.bank);
  }

  sink() { this.alive = false; this.ruin = 0; this.spin = Math.sign(this.latSpeed) || 1; }

  /** Kapal rusak: berputar lepas kendali, melambat, lalu tenggelam. */
  founder(dt: number, time: number) {
    const limit = this.path.halfWidth(this.z) - 4;
    this.ruin += dt;
    this.speed = damp(this.speed, 3, 0.9, dt);
    this.yaw = damp(this.yaw, 0, 1, dt); this.steer = 0; this.surge = 0;
    this.move(dt, time);
    this.lat = clamp(this.lat, -limit, limit);
    const down = Math.max(0, this.ruin - 1.25), wild = smooth(0, 1.2, this.ruin);
    this.group.rotation.y += this.spin * this.ruin * 1.5;
    this.group.rotation.z += this.spin * wild * 0.7; this.group.rotation.x += down * 0.35;
    this.group.position.y += Math.sin(Math.min(this.ruin, 1.25) / 1.25 * Math.PI) * 1.4 - down * down * 1.6;
    this.group.visible = this.group.position.y > -5;
  }

  shift(dz: number) { this.z += dz; this.previous.z += dz; this.position.z += dz; this.group.position.z += dz; }

  readWake(out: Float32Array) {
    const cos = this.path.sample(this.z).cos;
    for (let i = 0; i < out.length; i++) out[i] = this.wake[Math.floor(this.z - i * 5 * cos) & 127];
  }

  muzzle(side: number) {
    return { z: this.path.advance(this.z, 2.8), lat: this.lat + side * 1.42 + this.yaw * 2.8, y: this.position.y + 0.62 + side * Math.sin(this.bank) * 1.42 };
  }
}
