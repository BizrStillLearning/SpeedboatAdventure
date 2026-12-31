import * as THREE from 'three';
import type { Triple } from './types';

/** Layer objek yang ikut terekam di pantulan lingkungan. */
export const REFLECTED = 1;

/** Satu bagian model: geometri + warna + posisi + rotasi. */
export function part(geometry: THREE.BufferGeometry, color: THREE.ColorRepresentation | null, position: Triple = [0, 0, 0], rotation: Triple = [0, 0, 0]) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rotation)).setPosition(...position));
  if (color !== null) {
    const c = new THREE.Color(color), n = g.attributes.position.count, colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return g;
}

/** Gabungkan beberapa part menjadi satu geometri (satu draw call). */
export function merge(parts: THREE.BufferGeometry[]) {
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv', 'color'].filter(k => parts.every(g => g.attributes[k]))) {
    const data = new Float32Array(parts.reduce((n, g) => n + g.attributes[name].array.length, 0));
    let at = 0;
    for (const g of parts) { data.set(g.attributes[name].array, at); at += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(data, name === 'uv' ? 2 : 3));
  }
  return out;
}

export const box = (x: number, y: number, z: number) => new THREE.BoxGeometry(x, y, z);

export const cylinder = (top: number, bottom: number, h: number, n: number = 16) => new THREE.CylinderGeometry(top, bottom, h, n);

/** power > 1 = lebih terang dari putih; baru dipotong halus oleh tone mapping. */
export const additive = (color: THREE.ColorRepresentation, opacity: number, power: number = 1) => new THREE.MeshBasicMaterial({
  color: new THREE.Color(color).multiplyScalar(power), opacity, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
