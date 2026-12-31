import * as THREE from 'three';
import { COLOR, CONFIG } from '../core/config';
import { TAU, mod } from '../core/math';
import { AtmosphericScattering } from '../rendering/AtmosphericScattering';
import { tiles } from './tiles';
import { WAVES } from './waves';
import type { Uniforms } from '../core/types';
import type { Speedboat } from '../player/Speedboat';
import type { RiverPath } from './RiverPath';
import type { TerrainGenerator } from './TerrainGenerator';

export class WaterSystem {
  path: RiverPath;
  terrain: TerrainGenerator;
  scroll: THREE.Vector2[];
  uniforms: Uniforms;
  material: THREE.MeshStandardMaterial;

  constructor(path: RiverPath, terrain: TerrainGenerator, map: THREE.Texture) {
    this.path = path; this.terrain = terrain;
    const color = (c: number) => ({ value: new THREE.Color(c) });
    this.scroll = [0, 1, 2].map(() => new THREE.Vector2());
    this.uniforms = {
      tWater: { value: map }, uScroll: { value: this.scroll }, uTime: { value: 0 }, uBoatZ: { value: 0 }, uWake: { value: new Float32Array(16) },
      uImpact: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, 0, -100, 0)) }, // x, z, waktu benturan, kekuatan
      uDeep: color(COLOR.deepWater), uWater: color(COLOR.water), uShallow: color(COLOR.shallow), uFoam: color(COLOR.foam),
    };
    this.buildMaterial();
  }

  static height(x: number, z: number, time: number) {
    let y = 0;
    for (const [amp, n, kx, speed] of WAVES) y += amp * Math.sin(z * n * TAU / CONFIG.period + x * kx + time * speed);
    return y;
  }

  buildMaterial() {
    const L = CONFIG.period.toFixed(1);
    const material = this.material = new THREE.MeshStandardMaterial({ roughness: 0.1, metalness: 0, transparent: true, envMapIntensity: CONFIG.graphics.simpleWater ? 0 : 0.7 });
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, this.uniforms);
      AtmosphericScattering.apply(shader);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aRiver; uniform float uTime; varying vec4 vRiver; varying vec3 vWorld;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          ${WAVES.map(([amp, n, kx, speed]) => `transformed.y += ${amp} * sin(position.z * ${(n * TAU / CONFIG.period).toFixed(8)} + position.x * ${kx.toFixed(3)} + uTime * ${speed.toFixed(2)});`).join('\n')}
          vRiver = aRiver; vWorld = vec3(position.x, transformed.y, position.z);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D tWater; uniform vec2 uScroll[3]; uniform float uTime, uBoatZ, uWake[16]; uniform vec4 uImpact[6];
          uniform vec3 uDeep, uWater, uShallow, uFoam;
          varying vec4 vRiver; varying vec3 vWorld; // vRiver: jarak ke tengah, kemiringan arah, kedalaman nyata, jarak ke tepi`)
        .replace('#include <color_fragment>', `
          vec2 p = vWorld.xz;
          float dist = length(vViewPosition);
          // Tiga lapis normal map dengan arah, skala, dan kecepatan berbeda.
          vec4 a = texture2D(tWater, p * ${tiles(31)} + uScroll[0]);
          vec4 b = texture2D(tWater, vec2(p.x + p.y, p.y - p.x) * ${tiles(15)} + uScroll[1]);
          vec4 c = ${CONFIG.graphics.simpleWater ? 'b.yxzw' : `texture2D(tWater, p.yx * ${tiles(5.6)} + uScroll[2])`};
          vec2 sa = a.xy * 2. - 1., sb = b.xy * 2. - 1., sc = c.xy * 2. - 1.;
          vec2 slope = sa * .55 + vec2(sb.x - sb.y, sb.x + sb.y) * .3 + sc.yx * .32 * smoothstep(140., 20., dist);
          // Benturan musuh: gelombang melingkar, lalu buih yang menyebar dan pecah mengikuti pola noise.
          float impactFoam = 0.;
          for (int i = 0; i < 6; i++) {
            float age = uTime - uImpact[i].z;
            if (age > 9. || uImpact[i].w == 0.) continue;
            vec2 q = vec2(vWorld.x - uImpact[i].x, mod(vWorld.z - uImpact[i].y + ${(CONFIG.period / 2).toFixed(1)}, ${L}) - ${(CONFIG.period / 2).toFixed(1)});
            float d = length(q), reach = uImpact[i].w * (1.5 + 8. * (1. - exp(-age * .9)));
            if (d > reach + 12. + age * 8.) continue;
            float front = d - age * 9.;
            slope += q / max(d, .2) * sin(front * 1.5) * exp(-front * front * .035 - age * 1.1) * .55;
            float ragged = d + (a.b - .5) * 5. + (b.b - .5) * 3., life = 1. - age / 9.;
            float patchy = smoothstep(reach, reach * .35, ragged) * .9 + smoothstep(1.6 + age * .25, 0., abs(ragged - reach)) * .7;
            vec4 froth = texture2D(tWater, p * ${tiles(3.1)} + slope * .02);
            impactFoam = max(impactFoam, patchy * life * smoothstep(.85 - life * .75, 1.15 - life * .45, froth.a * .6 + froth.b * .5 + life * .25));
          }
          slope *= mix(1., .4, smoothstep(40., 420., dist)) * smoothstep(-.1, 1.2, vRiver.z);
          vec3 waterNormal = normalize(vec3(slope.x, 1., slope.y));

          float depth = max(vRiver.z, 0.), swell = a.b * .6 + b.b * .4;
          vec3 water = mix(uShallow, uWater, smoothstep(.1, 2.2, depth + swell * .5));
          water = mix(water, uDeep, smoothstep(2.6, 6.6, depth + (swell - .5) * 2.4));

          // Buih pantai mengikuti kedalaman nyata (0 = garis pertemuan air dan darat).
          float lap = .16 + .12 * sin(uTime * 1.1 + a.b * 9. + p.y * .21);
          float lace = texture2D(tWater, p * ${tiles(7.5)} + uScroll[0] * 1.7).a, shore = 0.;
          shore += smoothstep(lap + .16, lap - .06, vRiver.z) * smoothstep(.2, .62, lace + a.b * .3 - .05) * .9;
          float line = .75 + .3 * sin(uTime * .7 + b.b * 8. + p.y * .13);
          shore += smoothstep(.34, 0., abs(vRiver.z - line)) * smoothstep(.5, .85, lace + b.b * .3) * .55;
          shore *= smoothstep(6., 2.5, vRiver.w);
          float foam = clamp(max(shore, impactFoam), 0., 1.);

          // Jejak kapal, dalam koordinat sungai supaya ikut berbelok.
          float behind = mod(uBoatZ - vWorld.z, ${L}) * sqrt(1. + vRiver.y * vRiver.y);
          if (behind < 74.) {
            float f = behind / 5.; int k = int(f);
            float off = abs(vRiver.x - mix(uWake[k], uWake[min(k + 1, 15)], fract(f)));
            vec4 froth = texture2D(tWater, p * ${tiles(3.1)});
            float grain = .42 + .4 * froth.a + .5 * froth.b * lace, fade = 1. - behind / 74.;
            float arm = smoothstep(.45 + behind * .035, 0., abs(off - 1.3 - behind * .16));
            float churn = smoothstep(1.3 + behind * .03, .2, off);
            foam = max(foam, clamp(max(arm * fade * .8, churn * fade * fade) * grain, 0., 1.));
          }
          diffuseColor.rgb = mix(water, uFoam, foam);
          // Cahaya yang menembus lalu dihamburkan partikel glasial di dalam air; inilah sumber warna turquoise.
          totalEmissiveRadiance += water * (uSunLight * .1 + vec3(.05, .11, .12)) * (1. - foam);
          ${CONFIG.graphics.simpleWater ? `// Pantulan langit dihitung langsung, tanpa cube map.
          vec3 toWater = inverseTransformDirection(-normalize(vViewPosition), viewMatrix);
          vec3 mirrored = reflect(toWater, waterNormal);
          float fresnel = .02 + .98 * pow(1. - max(dot(-toWater, waterNormal), 0.), 5.);
          totalEmissiveRadiance += mix(uHazeCool, uHazeWarm, pow(max(dot(mirrored, uSunDir), 0.), 5.)) * fresnel * .55 * (1. - foam);` : ''}
          diffuseColor.a = max(mix(.12, .96, smoothstep(0., 3.2, depth)), foam * .95);`)
        .replace('#include <roughnessmap_fragment>', `
          float roughnessFactor = mix(roughness + smoothstep(30., 500., dist) * .16, .75, foam);`)
        .replace('#include <normal_fragment_maps>', `normal = normalize((viewMatrix * vec4(waterNormal, 0.)).xyz);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          reflectedLight.directSpecular = min(reflectedLight.directSpecular * .6, vec3(9.)); // kilau keemasan boleh melewati ambang bloom`);
    };
  }

  buildChunk(index: number) {
    // Kolom rapat di sekitar garis pantai, tempat kedalaman berubah cepat.
    const ROWS = 80, SIDE = [6, 4, 2.6, 1.4, 0.4, -0.6, -1.6, -3, -5, -8], position: number[] = [], river: number[] = [], triangles: number[] = [], n = SIDE.length * 2 + 1;
    for (let r = 0; r <= ROWS; r++) {
      const z = (index + r / ROWS) * CONFIG.chunkLength, p = this.path.sample(z), half = this.path.halfWidth(z);
      const lateral = [...SIDE.map(s => -(half + s)), 0, ...SIDE.map(s => half + s).reverse()];
      lateral.forEach((lat, c) => {
        const x = p.x + lat / p.cos, a = r * n + c;
        position.push(x, 0, z);
        river.push(lat, p.slope, -this.terrain.height(x, z), half - Math.abs(lat));
        if (r < ROWS && c < n - 1) triangles.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute('aRiver', new THREE.Float32BufferAttribute(river, 4));
    g.setIndex(triangles);
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, this.material);
    mesh.receiveShadow = true;
    return mesh;
  }

  update(time: number, boat: Speedboat) {
    this.uniforms.uTime.value = time;
    this.uniforms.uBoatZ.value = mod(boat.z, CONFIG.period);
    boat.readWake(this.uniforms.uWake.value);
    // Dibungkus ke 0..1: pergeseran satu ubin penuh tidak terlihat, dan presisi tetap terjaga.
    this.scroll[0].set(mod(time * 0.021, 1), mod(time * 0.034, 1));
    this.scroll[1].set(mod(-time * 0.045, 1), mod(time * 0.028, 1));
    this.scroll[2].set(mod(time * 0.11, 1), mod(-time * 0.09, 1));
  }
}
