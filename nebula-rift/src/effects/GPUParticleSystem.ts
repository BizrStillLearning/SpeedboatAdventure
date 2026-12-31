import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { mod } from '../core/math';
import { ScreenPass } from '../rendering/ScreenPass';
import { ParticleLightingSystem } from './ParticleLightingSystem';
import { ParticlePool } from './ParticlePool';
import { PARTICLES, PARTICLE_ID, PARTICLE_MOTION_GLSL } from './particles';
import type { ParticleKind } from './particles';

/*
 * GPU PARTICLE SYSTEM: buffer atribut, shader, dan penulisan data kelahiran.
 */
export class GPUParticleSystem {
  pool: ParticlePool;
  data: Float32Array;
  buffer: THREE.InterleavedBuffer;
  geometry: THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>;
  instanced: boolean;
  mesh: THREE.Mesh | THREE.Points;
  random: () => number;
  camera: THREE.PerspectiveCamera;
  spawned: number;
  uploads: number;
  written: boolean;

  static STRIDE = 12;

  /** Satu material untuk semua jenis. Alpha premultiplied: cahaya keluar dengan alpha 0 (aditif), asap dan air dengan alpha penuh. */
  static material(lighting: ParticleLightingSystem) {
    const kinds = Object.values(PARTICLES), list = (type: string, pick: (kind: (typeof kinds)[number]) => number[]) => `${type}[](${kinds.map(k => `${type}(${pick(k).map(v => v.toFixed(3))})`)})`, n = kinds.length;
    return new THREE.ShaderMaterial({
      uniforms: lighting.uniforms, transparent: true, depthTest: false, depthWrite: false, // kedalaman diuji di softDepth
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `
        ${PARTICLE_MOTION_GLSL} ${ParticleLightingSystem.VERTEX}
        uniform float uScale, uMaxPoint; uniform vec3 uCameraVelocity;
        const vec4 GROW[${n}] = ${list('vec4', k => [...k.grow, ...k.fade])};
        const vec4 FROM[${n}] = ${list('vec4', k => [...k.from, k.alpha])};
        const vec4 TO[${n}] = ${list('vec4', k => [...k.to, k.shape])};
        const float ERODE[${n}] = float[](${kinds.map(k => (k.erode ?? 0.38).toFixed(2))});
        varying vec4 vColor, vShape; varying vec3 vStreak; varying float vDepth, vSoft, vAge, vHeat, vLod;
        void main() {
          gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; // di luar layar kecuali terbukti hidup
          float age = uTime - aBirth.x, life = aBirth.y;
          if (age < 0. || age >= life) return;
          int kind = int(aKind.x + .5); float t = age / life, seed = aBirth.z;
          vec4 grow = GROW[kind], from = FROM[kind], to = TO[kind];
          vec3 world = travel(position, aVelocity, age, seed, MOTION[kind]);
          vec4 mv = viewMatrix * vec4(world, 1.);
          vDepth = -mv.z;
          if (vDepth < .6) return;
          float size = max(aBirth.w + grow.x * (.7 + .6 * seed) * (1. - exp(-grow.y * age)) / grow.y, .01);
          bool streak = to.w == 2. || to.w == 4.;
          float alpha = from.w * smoothstep(0., grow.z + 1e-4, t) * pow(1. - t, grow.w);
          if (!streak) alpha *= kind == ${PARTICLE_ID.trail} ? smoothstep(16., 38., vDepth) : smoothstep(3., 11., vDepth); // tidak menutupi kamera; jejak rudal juga tidak menutupi kapal
          if (alpha < .004) return;
          gl_Position = projectionMatrix * mv;
          float width = size * uScale / vDepth, total = width;
          vStreak = vec3(1., 0., 0.);
          if (streak) { // memanjang searah gerak relatif terhadap kamera, seperti jejak rana
            vec3 m = MOTION[kind], now = aVelocity * exp(-m.x * age); now.y -= m.y * (1. - exp(-m.x * age)) / m.x;
            vec4 tail = projectionMatrix * viewMatrix * vec4(world - (now - uCameraVelocity) * (kind == ${PARTICLE_ID.spark} ? .022 : .009), 1.);
            vec2 d = (gl_Position.xy / gl_Position.w - tail.xy / tail.w) * uScale * vec2(.6, .6);
            float along = min(length(d), kind == ${PARTICLE_ID.spark} ? 46. : min(width * 4., 18.));
            alpha *= smoothstep(5., 16., vDepth);
            if (width < 1.6) { alpha *= width / 1.6; width = 1.6; } // lebih kecil dari satu piksel: redupkan, jangan berkedip
            total = along + width;
            vStreak = vec3(along > .5 ? normalize(d) : vec2(1., 0.), width / total);
          }
          gl_PointSize = min(total, uMaxPoint);
          vLod = log2(128. * .38 / gl_PointSize); // eksplisit: sebagian driver memecah titik jadi dua segitiga dan salah menghitung mipmap di garis temunya
          vColor = vec4(mix(from.rgb, to.rgb, sqrt(t)), alpha);
          if (to.w > .5 && to.w < 3.5) vColor.rgb *= aKind.y;
          vShape = vec4(to.w, seed, t, ERODE[kind]);
          if (to.w == 3. || to.w == 1.) vDepth -= min(size * .5, 3.); // cahaya meluap ke depan objek di pusatnya
          vSoft = clamp(size * .45, .12, 2.2); vAge = age;
          vHeat = kind == ${PARTICLE_ID.smoke} ? aKind.y * exp(-age * 3.6) : 0.;
          lightParticle(world, to.w > .5 && to.w < 3.5 ? 1. : 0.);
        }`,
      fragmentShader: `
        ${ParticleLightingSystem.FRAGMENT}
        uniform sampler2D tNoise;
        varying vec4 vColor, vShape; varying vec3 vStreak; varying float vDepth, vSoft, vAge, vHeat, vLod;
        // Warna benda panas: merah gelap, oranye, kuning, putih kekuningan.
        vec3 blackbody(float h) { return vec3(1.7, .16, .015) * smoothstep(0., .35, h) + vec3(2.6, 1.15, .1) * smoothstep(.25, .7, h) + vec3(3.4, 3.1, 1.7) * smoothstep(.62, 1.05, h); }
        void main() {
          vec2 q = gl_PointCoord * 2. - 1.; q.y = -q.y;
          float shape = vShape.x, seed = vShape.y, t = vShape.z, r2 = dot(q, q);
          if (shape == 2. || shape == 4.) {
            float along = dot(q, vStreak.xy), across = abs(dot(q, vec2(-vStreak.y, vStreak.x)));
            float d = length(vec2(max(abs(along) - (1. - vStreak.z), 0.), across)) / vStreak.z;
            float a = smoothstep(1., .1, d) * vColor.a * (shape == 2. ? mix(.35, 1., along * .5 + .5) : 1.) * softDepth(vDepth, vSoft);
            if (a < .004) discard;
            if (shape == 2.) gl_FragColor = vec4(vColor.rgb * vAir * a, 0.);
            else gl_FragColor = vec4((lightVolume(vColor.rgb, vec3(0., .5, .8), 1.6) * vAir + vHaze) * a, a);
            return;
          }
          if (r2 >= 1.) discard;
          if (shape == 3.) {
            float a = vColor.a * softDepth(vDepth, vSoft), core = exp(-r2 * 7.) + .25 * exp(-r2 * 2.2) * (1. - r2);
            gl_FragColor = vec4(vColor.rgb * vAir * core * a, 0.);
            return;
          }
          // Gumpalan: bola lunak yang dikikis noise, berputar pelan, makin terkikis seiring umur.
          float turn = seed * 6.283 + vAge * (seed - .5) * .9, c = cos(turn), s = sin(turn);
          mat2 spin = mat2(c, s, -s, c);
          vec2 uv = spin * q * .19 + vec2(seed * 7.3, seed * 3.1);
          vec4 broad = textureLod(tNoise, uv + vAge * .015, vLod), fine = textureLod(tNoise, uv * 2.7 - vAge * .04, vLod + 1.43);
          float grain = broad.b * .65 + fine.a * .35, body = (1. - r2) * (1. - r2 * .3);
          float density = smoothstep(.0, .5, body * 1.15 + (grain - .5) * 1.5 * (.55 + r2) - .18 - t * vShape.w);
          float a = density * vColor.a * softDepth(vDepth, vSoft);
          if (a < .004) discard;
          if (shape == 1.) {
            float heat = density * (1.12 - t * 1.05) + (fine.b - .5) * .7 - r2 * .3 - (1. - grain) * .45 + .12;
            gl_FragColor = vec4(blackbody(heat) * vColor.rgb * vAir * a, a * (.5 + .3 * t)); // api ikut menutup latar, jadi gumpalan di depan tetap terbaca dan tidak menumpuk menjadi putih
            return;
          }
          vec2 bump = (broad.rg * 2. - 1.) * .8 + (fine.rg * 2. - 1.) * .5;
          vec3 normal = normalize(vec3(q + bump * spin, sqrt(1. - r2) * .9 + .15));
          vec3 color = lightVolume(vColor.rgb * (.65 + .7 * grain), normal, (1. - density) * (1. - density * .5) + r2 * .15);
          color = color * vAir + vHaze + blackbody(density * vHeat + (fine.b - .5) * .4) * step(.02, vHeat) * vHeat * vAir;
          gl_FragColor = vec4(${ScreenPass.encode('color')} * a, a);
        }`,
    });
  }

  constructor(capacity: number, build: (geometry: THREE.BufferGeometry) => THREE.Mesh | THREE.Points, options: { shape?: THREE.BufferGeometry; random: () => number; camera: THREE.PerspectiveCamera }) {
    const { STRIDE } = GPUParticleSystem;
    this.pool = new ParticlePool(capacity);
    this.data = new Float32Array(capacity * STRIDE);
    this.buffer = options.shape ? new THREE.InstancedInterleavedBuffer(this.data, STRIDE) : new THREE.InterleavedBuffer(this.data, STRIDE);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    const g = this.geometry = options.shape ? new THREE.InstancedBufferGeometry().copy(options.shape as THREE.InstancedBufferGeometry) : new THREE.BufferGeometry();
    ([[options.shape ? 'aOrigin' : 'position', 3], ['aVelocity', 3], ['aBirth', 4], ['aKind', 2]] as [string, number][]).reduce((at, [name, size]) => {
      g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.buffer, size, at));
      return at + size;
    }, 0);
    this.instanced = !!options.shape;
    this.mesh = build(g);
    this.mesh.frustumCulled = false; // posisi hanya diketahui GPU; yang di belakang kamera disaring saat lahir dan di vertex shader
    this.random = options.random; this.camera = options.camera;
    this.spawned = 0; this.uploads = 0; this.written = false;
  }

  /** Tulis data kelahiran ke satu slot. at = waktu lahir, boleh sedikit di masa lalu atau di depan. */
  spawn(kind: ParticleKind, now: number, pos: THREE.Vector3, vx: number, vy: number, vz: number, life: number, size: number, intensity: number = 1, at: number = now) {
    const L = CONFIG.period, ahead = mod(pos.z - this.camera.position.z + L / 2, L) - L / 2;
    if (ahead < -8) return;
    const slot = this.pool.take(now, at + life + 0.02);
    if (slot < 0) return;
    const { data } = this, { STRIDE } = GPUParticleSystem, ranges = this.buffer.updateRanges, start = slot * STRIDE;
    data[start] = pos.x; data[start + 1] = pos.y; data[start + 2] = pos.z;
    data[start + 3] = vx; data[start + 4] = vy; data[start + 5] = vz;
    data[start + 6] = at; data[start + 7] = life; data[start + 8] = this.random(); data[start + 9] = size;
    data[start + 10] = PARTICLE_ID[kind]; data[start + 11] = intensity;
    const last = ranges[ranges.length - 1];
    if (last && last.start + last.count === start) last.count += STRIDE; else this.buffer.addUpdateRange(start, STRIDE);
    this.written = true; this.spawned++;
  }

  /** Akhir frame: kirim hanya slot yang baru ditulis, dan gambar hanya rentang yang masih hidup. */
  flush(now: number) {
    const { pool, buffer } = this;
    if (this.written) {
      if (buffer.updateRanges.length > 64) { buffer.clearUpdateRanges(); buffer.addUpdateRange(0, pool.active * GPUParticleSystem.STRIDE); }
      buffer.needsUpdate = true; this.uploads++; this.written = false;
    }
    pool.settle(now);
    if (this.instanced) (this.geometry as THREE.InstancedBufferGeometry).instanceCount = pool.active; else this.geometry.setDrawRange(0, pool.active);
    this.mesh.visible = pool.active > 0;
  }

  clear() {
    this.pool.clear();
    this.data.fill(0);
    this.buffer.clearUpdateRanges();
    this.buffer.needsUpdate = true;
  }
}
