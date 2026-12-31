import * as THREE from 'three';
import { expect, it } from 'vitest';
import { CONFIG } from '../../src/core/config';
import { KeyboardInput } from '../../src/input/KeyboardInput';
import { InputManager } from '../../src/input/InputManager';
import { NoiseGenerator } from '../../src/world/NoiseGenerator';
import { RiverPath } from '../../src/world/RiverPath';
import { SnowSystem } from '../../src/world/SnowSystem';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';

const noise = new NoiseGenerator(CONFIG.seed, CONFIG.period), path = new RiverPath(noise, CONFIG.period), materials: any = { rock: new THREE.Material() }, terrain = new TerrainGenerator(noise, path, new SnowSystem(noise), materials);

it('tinggi terrain sama di batas dunia', () => { for (let x = -600; x <= 600; x += 7) expect(terrain.height(x, 0)).toBeCloseTo(terrain.height(x, CONFIG.period), 6); });

it('posisi dan normal menyambung antar chunk', () => {
  const a = terrain.buildChunk(31).geometry.attributes, b = terrain.buildChunk(0).geometry.attributes, w = terrain.offsets.length, { rows } = CONFIG.terrain;
  for (let k = 0; k < w; k++) for (const [name, axes] of [['position', [0, 1]], ['normal', [0, 1, 2]]] as const) for (const axis of axes) expect(a[name].getComponent((rows + 1) * w + k, axis)).toBeCloseTo(b[name].getComponent(w + k, axis), 3);
});

it('terrain kasar menutup bidang yang sama, menghadap ke atas, dan tepinya memakai semua vertex', () => {
  const { geometry } = terrain.buildChunk(0), { position } = geometry.attributes, w = terrain.offsets.length, { rows } = CONFIG.terrain;
  const area = (index: THREE.BufferAttribute) => { let sum = 0; for (let i = 0; i < index.count; i += 3) { const [a, b, c] = [0, 1, 2].map(k => index.getX(i + k)), x = (k: number) => position.getX(k), z = (k: number) => position.getZ(k), s = (z(b) - z(a)) * (x(c) - x(a)) - (x(b) - x(a)) * (z(c) - z(a)); expect(s).toBeGreaterThan(0); sum += s; } return sum; };
  const { fine, coarse } = geometry.userData; expect(coarse.count).toBeLessThan(fine.count * 0.3); expect(area(coarse) / area(fine)).toBeCloseTo(1, 3);
  const used = new Set(coarse.array); for (let c = 0; c < w; c++) { expect(used.has(w + c)).toBe(true); expect(used.has((rows + 1) * w + c)).toBe(true); }
});

it('keyboard dan sumber lain dijumlahkan dalam batas -1..1', () => {
  const target = new EventTarget(), used: string[] = [], keys = new KeyboardInput(a => { used.push(a); return true; }, () => {}, target);
  const press = (type: string, key: string) => target.dispatchEvent(Object.assign(new Event(type), { key }));
  const input = new InputManager([keys, { read: () => ({ steer: 0.5, throttle: -0.25 }), clear() {} }]);
  press('keydown', 'ArrowLeft'); expect(input.read()).toEqual({ steer: 1, throttle: -0.25 }); press('keydown', 'F'); press('keydown', ' '); expect(used).toEqual(['flare', 'pause']);
  press('keyup', 'ArrowLeft'); expect(input.read().steer).toBe(0.5); press('keydown', 'ArrowUp'); input.clear(); expect(keys.read().throttle).toBe(0);
});
