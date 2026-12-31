import * as THREE from 'three';
import { CONFIG } from '../core/config';
import type { Shader } from '../core/types';

/*
 * ATMOSPHERIC SCATTERING: hamburan Rayleigh dan Mie, dihitung sekali menjadi tekstur.
 * Tekstur langit: sumbu X = sudut mendatar dari matahari (0..180 derajat, simetris),
 * sumbu Y = ketinggian pandang (akar kuadrat, supaya rapat di dekat horizon).
 */
export class AtmosphericScattering {
  skyTime: number;
  sunColor: THREE.Color;
  ambientColor: THREE.Color;
  p: { density: number; turbidity: number; mieG: number; intensity: number; haze: number; };
  rayleigh: number[];
  ozone: number[];
  mie: number[];
  depth: number[];

  static WIDTH = 48;
  static HEIGHT = 96;

  /** Dipakai bersama oleh langit dan semua material, jadi warna kabut selalu sama dengan langit di belakangnya. */
  static UNIFORMS = {
    tSkyRayleigh: { value: null as THREE.DataTexture | null }, tSkyMie: { value: null as THREE.DataTexture | null }, tTerrainShadow: { value: null as THREE.DataTexture | null },
    uTerrainArea: { value: new THREE.Vector4(0, 1, 0, 1) }, // x awal, lebar, z awal, panjang
    uSunDir: { value: new THREE.Vector3(0, 0, 1) }, uSunLight: { value: new THREE.Color() }, uMieG: { value: 0.76 },
    uHazeRayleigh: { value: new THREE.Vector3() }, uHazeMie: { value: 0 },
    uHazeWarm: { value: new THREE.Vector3() }, uHazeCool: { value: new THREE.Vector3() }, // warna cakrawala ke arah dan membelakangi matahari
  };

  static get GLSL() { return /* glsl */`
    uniform sampler2D tSkyRayleigh, tSkyMie, tTerrainShadow;
    uniform vec4 uTerrainArea; uniform vec3 uSunDir, uSunLight, uHazeRayleigh, uHazeWarm, uHazeCool; uniform float uMieG, uHazeMie;
    // Fase Mie (Cornette-Shanks): cahaya terutama diteruskan ke depan, menjadi halo di sekitar matahari.
    float miePhase(float mu) {
      float g2 = uMieG * uMieG;
      return .1194 * (1. - g2) * (1. + mu * mu) / ((2. + g2) * pow(1. + g2 - 2. * uMieG * mu, 1.5));
    }
    // sunlit: porsi udara yang terkena matahari; udara di dalam bayangan gunung kehilangan sebagian cahaya Mie.
    vec3 skyColor(vec3 d, float sunlit) {
      float around = acos(clamp(dot(normalize(d.xz + 1e-5), normalize(uSunDir.xz)), -1., 1.)) / 3.14159265;
      float up = sqrt(asin(clamp(d.y, 0., 1.)) / 1.57079633);
      vec2 uv = (vec2(around, up) * vec2(${AtmosphericScattering.WIDTH - 1}, ${AtmosphericScattering.HEIGHT - 1}) + .5) / vec2(${AtmosphericScattering.WIDTH}, ${AtmosphericScattering.HEIGHT});
      return texture2D(tSkyRayleigh, uv).rgb + texture2D(tSkyMie, uv).rgb * miePhase(dot(d, uSunDir)) * sunlit;
    }
    vec3 skyColor(vec3 d) { return skyColor(d, 1.); }
    // Bayangan pegunungan jarak jauh: 1 = matahari terlihat dari titik ini.
    float sunVisibility(vec3 p) {
      float top = texture2D(tTerrainShadow, (p.xz - uTerrainArea.xz) / uTerrainArea.yw).r;
      return smoothstep(-5., 7. + max(p.y - 80., 0.) * .4, p.y - top); // tepi lebih lembut di puncak, tempat mesh terrain kasar
    }
    // Perspektif atmosfer: cahaya objek diserap per panjang gelombang, lalu diganti cahaya yang dihamburkan udara.
    vec3 airTransmittance(vec3 p) {
      float d = distance(p, cameraPosition);
      float k = (p.y - cameraPosition.y) / 120.; // partikel Mie mengendap di lembah
      float valley = exp(-cameraPosition.y / 120.) * (abs(k) < .01 ? 1. : (1. - exp(-k)) / k);
      return exp(-(uHazeRayleigh + uHazeMie * valley) * d) * (1. - smoothstep(${(CONFIG.viewDistance * 0.72).toFixed(1)}, ${CONFIG.viewDistance.toFixed(1)}, d));
    }
    vec3 aerialPerspective(vec3 color, vec3 p, float sunlit) {
      vec3 ray = p - cameraPosition, through = airTransmittance(p); float d = length(ray); ray /= d;
      ${CONFIG.graphics.simpleAir
        ? 'vec3 haze = mix(uHazeCool, uHazeWarm, pow(max(dot(ray, uSunDir), 0.), 14.)); // dua warna, tanpa membaca tekstur langit'
        : 'vec3 haze = skyColor(normalize(vec3(ray.x, max(ray.y, .012), ray.z)), mix(mix(.3, 1., sunlit), 1., smoothstep(250., 900., d)));'}
      return color * through + haze * (1. - through);
    }`; }

  constructor() {
    this.skyTime = 0;
    const make = () => {
      const t = new THREE.DataTexture(new Uint16Array(AtmosphericScattering.WIDTH * AtmosphericScattering.HEIGHT * 4),
        AtmosphericScattering.WIDTH, AtmosphericScattering.HEIGHT, THREE.RGBAFormat, THREE.HalfFloatType); // half float selalu bisa difilter di WebGL 2
      t.minFilter = t.magFilter = THREE.LinearFilter;
      return t;
    };
    AtmosphericScattering.UNIFORMS.tSkyRayleigh.value = make();
    AtmosphericScattering.UNIFORMS.tSkyMie.value = make();
    this.sunColor = new THREE.Color(); this.ambientColor = new THREE.Color();
  }

  /** Terapkan arah matahari dan parameter atmosfer, lalu hitung ulang tekstur langit. Tidak dipanggil per frame. */
  update({ elevation, azimuth }: typeof CONFIG.sun, parameters: typeof CONFIG.atmosphere) {
    const e = elevation * Math.PI / 180, a = azimuth * Math.PI / 180, U = AtmosphericScattering.UNIFORMS;
    U.uSunDir.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)); // azimuth 0 = arah perjalanan (+Z)
    this.p = parameters;
    const { density, turbidity, haze } = parameters;
    // Koefisien di permukaan laut (per meter) untuk merah, hijau, biru.
    this.rayleigh = [5.8e-6, 13.5e-6, 33.1e-6].map(b => b * density);
    this.ozone = [0.65e-6, 1.88e-6, 0.085e-6].map(b => b * density);
    this.mie = [0.72, 1, 1.42].map(k => k * 4e-6 * turbidity); // partikel halus menyerap biru lebih kuat, sehingga cahaya senja menjadi jingga
    U.uMieG.value = parameters.mieG;
    // Dunia game hanya ratusan meter, jadi hamburan jarak dekat diperkuat dengan perbandingan warna yang sama.
    U.uHazeRayleigh.value.fromArray(this.rayleigh).multiplyScalar(30 * haze);
    U.uHazeMie.value = 0.00042 * haze;
    this.computeSky(U.uSunDir.value);
  }

  /** Kedalaman optik dari ketinggian h ke luar atmosfer. mu = kosinus terhadap zenit. Hasil di this.depth: Rayleigh, Mie, ozon. */
  opticalDepth(h: number, mu: number) {
    const R = 6.36e6, r = R + h, top = R + 1e5, b = r * mu, length = -b + Math.sqrt(b * b - r * r + top * top), out = this.depth ??= [0, 0, 0], STEPS = 10;
    out[0] = out[1] = out[2] = 0;
    for (let i = 0, last = 0; i < STEPS; i++) {
      const next = length * ((i + 1) / STEPS) ** 2, t = (last + next) / 2, dt = next - last; // langkah pendek di udara padat
      const y = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * mu * t) - R);
      out[0] += Math.exp(-y / 8000) * dt; out[1] += Math.exp(-y / 1200) * dt;
      out[2] += Math.max(0, 1 - Math.abs(y - 25000) / 15000) * dt;
      last = next;
    }
    return out;
  }

  transmittance(depth: number[], channel: number) {
    return Math.exp(-(this.rayleigh[channel] * depth[0] + this.mie[channel] * 1.11 * depth[1] + this.ozone[channel] * depth[2]));
  }

  computeSky(sun: THREE.Vector3) {
    const start = performance.now(), { WIDTH: W, HEIGHT: H, UNIFORMS: U } = AtmosphericScattering, R = 6.36e6, STEPS = 18, { intensity } = this.p;
    const skyR = U.tSkyRayleigh.value!, skyM = U.tSkyMie.value!, half = THREE.DataUtils.toHalfFloat, dataR = skyR.image.data as Uint16Array, dataM = skyM.image.data as Uint16Array, sunFlat = Math.hypot(sun.x, sun.z);
    const view = [0, 0, 0], ray = [0, 0, 0], mie = [0, 0, 0], ambient = [0, 0, 0];
    let weight = 0;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const el = (j / (H - 1)) ** 2 * Math.PI / 2, az = i / (W - 1) * Math.PI, dy = Math.sin(el), flat = Math.cos(el), dx = Math.cos(az) * flat; // x = arah matahari
      const mu = dx * sunFlat + dy * sun.y, phase = 0.0597 * (1 + mu * mu), r0 = R + 2, b = r0 * dy;
      const length = -b + Math.sqrt(b * b - r0 * r0 + (R + 1e5) ** 2);
      view.fill(0); ray.fill(0); mie.fill(0);
      for (let s = 0, last = 0; s < STEPS; s++) {
        const next = length * ((s + 1) / STEPS) ** 2, t = (last + next) / 2, dt = next - last;
        const px = dx * t, py = r0 + dy * t, pz = Math.sin(az) * flat * t, r = Math.sqrt(px * px + py * py + pz * pz), h = Math.max(0, r - R);
        const dR = Math.exp(-h / 8000) * dt, dM = Math.exp(-h / 1200) * dt, dO = Math.max(0, 1 - Math.abs(h - 25000) / 15000) * dt;
        const light = this.opticalDepth(h, (px * sunFlat + py * sun.y) / r); // dari titik ini ke matahari
        for (let c = 0; c < 3; c++) {
          const seen = this.transmittance(view, c) * Math.exp(-0.5 * this.rayleigh[c] * dR), lit = this.transmittance(light, c);
          // Hamburan berulang didekati sebagai cahaya merata yang lebih sedikit terserap.
          ray[c] += seen * this.rayleigh[c] * dR * (lit * phase + Math.pow(lit, 0.35) * 0.018);
          mie[c] += seen * this.mie[1] * dM * lit;
        }
        view[0] += dR; view[1] += dM; view[2] += dO;
        last = next;
      }
      const at = (j * W + i) * 4, area = flat * (j / H); // bobot sudut ruang untuk cahaya ambien
      for (let c = 0; c < 3; c++) {
        dataR[at + c] = half(Math.min(ray[c] * intensity, 6e4));
        dataM[at + c] = half(Math.min(mie[c] * intensity, 6e4));
        ambient[c] += ray[c] * intensity * area;
      }
      dataR[at + 3] = dataM[at + 3] = half(1);
      weight += area;
    }
    skyR.needsUpdate = skyM.needsUpdate = true;
    this.ambientColor.setRGB(ambient[0] / weight, ambient[1] / weight, ambient[2] / weight, THREE.LinearSRGBColorSpace);
    const toSun = this.opticalDepth(2, sun.y);
    this.sunColor.setRGB(this.transmittance(toSun, 0), this.transmittance(toSun, 1), this.transmittance(toSun, 2), THREE.LinearSRGBColorSpace);
    U.uSunLight.value.copy(this.sunColor);
    const horizon = (i: number, mu: number, out: THREE.Vector3) => { // sama dengan skyColor() di shader pada ketinggian 3 derajat
      const at = (Math.round(Math.sqrt(3 / 90) * (H - 1)) * W + i) * 4, g = this.p.mieG, phase = 0.1194 * (1 - g * g) * (1 + mu * mu) / ((2 + g * g) * (1 + g * g - 2 * g * mu) ** 1.5);
      const [r, gr, b] = [0, 1, 2].map(c => THREE.DataUtils.fromHalfFloat(dataR[at + c]) + THREE.DataUtils.fromHalfFloat(dataM[at + c]) * phase);
      out.set(r, gr, b);
    };
    horizon(0, 0.94, U.uHazeWarm.value); horizon(W - 1, -0.95, U.uHazeCool.value);
    this.skyTime = performance.now() - start;
  }

  /** Sambungkan material Three.js ke atmosfer: bayangan pegunungan pada cahaya matahari dan perspektif udara. */
  static apply(shader: Shader) {
    Object.assign(shader.uniforms, AtmosphericScattering.UNIFORMS);
    const sunCall = 'getDirectionalLightInfo( directionalLight, directLight );';
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${AtmosphericScattering.GLSL}`)
      .replace('#include <lights_fragment_begin>', `
        vec3 airPosition = cameraPosition - (vec4(vViewPosition, 0.) * viewMatrix).xyz;
        float sunlit = sunVisibility(airPosition);
        ${THREE.ShaderChunk.lights_fragment_begin.replace(sunCall, `${sunCall}\n directLight.color *= sunlit;`)}`)
      .replace('vec3 totalDiffuse =', `
        #ifdef USE_CLEARCOAT // badan kapal: kilau matahari dibatasi supaya garis panel tetap terbaca
          reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(1.5, 1.2, .8));
          clearcoatSpecularDirect = min(clearcoatSpecularDirect, vec3(2.4, 1.9, 1.2));
        #endif
        vec3 totalDiffuse =`)
      .replace('#include <opaque_fragment>', `
        outgoingLight = aerialPerspective(outgoingLight, airPosition, sunlit);
        #include <opaque_fragment>`)
      .replace('#include <fog_fragment>', '');
  }
}
