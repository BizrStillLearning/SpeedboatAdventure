import * as THREE from 'three';

export const { clamp, lerp } = THREE.MathUtils;

export const TAU = Math.PI * 2;

export const breathe = () => new Promise(resolve => setTimeout(resolve, 0));

export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const damp = (from: number, to: number, rate: number, dt: number) => lerp(from, to, 1 - Math.exp(-rate * dt));

export const mod = (a: number, n: number) => ((a % n) + n) % n;

export const rand = (a: number, b: number) => a + Math.random() * (b - a);

export const REDUCED_MOTION = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Acak deterministik: seed sama, hasil sama. */
export function seededRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
