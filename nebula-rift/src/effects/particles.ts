import { CONFIG } from '../core/config';

/*
 * PARTIKEL GPU
 * CPU hanya menulis data kelahiran (asal, kecepatan, waktu lahir, umur, seed, ukuran,
 * jenis, intensitas) satu kali per partikel. Posisi, ukuran, warna, dan opacity pada
 * setiap frame dihitung vertex shader dari age = uTime - birthTime.
 *
 * motion: [hambatan udara, gravitasi (negatif = naik), turbulensi]
 * grow:   [laju membesar m/detik, perlambatan]     fade: [lama muncul, pangkat pudar]
 * shape:  0 gumpalan, 1 api, 2 goresan bercahaya, 3 cahaya bulat, 4 goresan air
 * erode:  seberapa cepat noise mengikis bentuk (bawaan 0.38)
 * from/to: warna awal dan akhir. Untuk shape 0 dan 4 = albedo, lainnya = cahaya HDR.
 */
interface Particle { motion: number[]; grow: number[]; fade: number[]; alpha: number; shape: number; erode?: number; from: number[]; to: number[] }

const table = {
  flash:   { motion: [2, 0, 0], grow: [80, 14], fade: [0, 1.6], alpha: 1, shape: 3, from: [13, 9.5, 5], to: [9, 3, 0.6] },
  fire:    { motion: [3.2, -7, 1.6], grow: [8, 3.2], fade: [0.03, 0.8], alpha: 1, shape: 1, from: [1, 1, 1], to: [1, 1, 1] },
  spark:   { motion: [0.9, 22, 0.3], grow: [0, 1], fade: [0, 0.7], alpha: 1, shape: 2, from: [10, 7, 3], to: [6, 1.3, 0.15] },
  smoke:   { motion: [1.6, -3.4, 2.4], grow: [4.2, 0.9], fade: [0.14, 1.2], alpha: 0.85, shape: 0, from: [0.05, 0.05, 0.055], to: [0.17, 0.17, 0.18] },
  trail:   { motion: [2.2, -0.7, 1], grow: [1.7, 0.45], fade: [0.04, 1.3], alpha: 0.5, shape: 0, from: [0.75, 0.78, 0.8], to: [0.17, 0.17, 0.19] },
  plume:   { motion: [2, 0, 0], grow: [-2, 0.1], fade: [0, 1.2], alpha: 1, shape: 3, from: [2, 7, 8.5], to: [0.1, 0.8, 2.4] },
  burner:  { motion: [2, 0, 0], grow: [-2, 0.1], fade: [0, 1.2], alpha: 1, shape: 3, from: [9, 4.2, 1.2], to: [3, 0.6, 0.08] },
  decoy:   { motion: [1.2, 0, 0], grow: [-1.2, 0.2], fade: [0, 1], alpha: 1, shape: 3, from: [11, 8, 5.5], to: [4, 0.9, 0.5] },
  energy:  { motion: [1.4, 4, 0.6], grow: [0, 1], fade: [0, 0.8], alpha: 1, shape: 2, from: [1.6, 6, 8], to: [0.05, 0.7, 3.5] },
  exhaust: { motion: [1.8, -0.8, 0.8], grow: [2.4, 0.8], fade: [0.15, 1.4], alpha: 0.16, shape: 0, from: [0.55, 0.65, 0.7], to: [0.4, 0.44, 0.48] },
  splash:  { motion: [0.5, 21, 0.5], grow: [2.2, 1.3], fade: [0.04, 0.7], alpha: 0.85, shape: 0, erode: 1, from: [1.25, 1.45, 1.45], to: [0.8, 1.1, 1.15] },
  spray:   { motion: [0.8, 16, 0.5], grow: [1.5, 1.5], fade: [0.05, 1], alpha: 0.36, shape: 0, erode: 1.1, from: [1.1, 1.3, 1.3], to: [0.8, 1, 1.05] },
  droplet: { motion: [0.25, 22, 0], grow: [0, 1], fade: [0, 0.4], alpha: 0.9, shape: 4, from: [0.75, 0.95, 0.97], to: [0.6, 0.85, 0.9] },
  mist:    { motion: [1.7, 0.8, 1], grow: [3.4, 0.9], fade: [0.15, 1.3], alpha: 0.3, shape: 0, from: [0.75, 0.86, 0.88], to: [0.7, 0.8, 0.84] },
  debris:  { motion: [0.35, 24, 0], grow: [0, 1], fade: [0, 0], alpha: 1, shape: 0, from: [1, 1, 1], to: [1, 1, 1] },
};

export type ParticleKind = keyof typeof table;
export const PARTICLES: Record<ParticleKind, Particle> = table;


/** Gerak tertutup (closed form): dipakai billboard dan serpihan, jadi hukum geraknya sama. */
export const PARTICLE_MOTION_GLSL = /* glsl */`
  uniform float uTime;
  attribute vec3 aVelocity; attribute vec4 aBirth; attribute vec2 aKind; // aBirth: birthTime, lifetime, seed, size; aKind: type, intensity
  const vec3 MOTION[${Object.keys(PARTICLES).length}] = vec3[](${Object.values(PARTICLES).map(k => `vec3(${k.motion.map(v => v.toFixed(3))})`)});
  vec3 travel(vec3 origin, vec3 velocity, float age, float seed, vec3 m) {
    float s = (1. - exp(-m.x * age)) / m.x;               // jarak tempuh per satuan kecepatan setelah hambatan udara
    vec3 p = origin + velocity * s;
    p.y -= m.y * (age - s) / m.x;                         // gravitasi menuju kecepatan terminal
    vec3 q = origin * vec3(.21, .3, .21) + seed * 2.2;    // tetangga mendapat dorongan mirip, jadi jejak tetap menyambung
    p += m.z * age / (1. + age * .4) * (sin(q.yzx * 1.7 + age * vec3(1.3, .9, 1.1)) + .5 * sin(q.zxy * 3.9 - age * 2.1)) * vec3(1., .55, 1.);
    p.z -= ${CONFIG.period.toFixed(1)} * floor((p.z - cameraPosition.z) / ${CONFIG.period.toFixed(1)} + .5); // salinan periodik terdekat: buffer tak perlu ditulis ulang di batas dunia
    return p;
  }`;

/** Nomor jenis di shader = urutan di tabel. */
export const PARTICLE_ID = Object.fromEntries(Object.keys(PARTICLES).map((kind, id) => [kind, id])) as Record<ParticleKind, number>;
