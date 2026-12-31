import * as THREE from 'three';
import { CONFIG, COLOR } from '../core/config';
import { ScreenPass } from '../rendering/ScreenPass';
import { AtmosphericScattering } from '../rendering/AtmosphericScattering';
import { ObjectMaskPass } from '../rendering/ObjectMaskPass';
import { SnowSystem } from './SnowSystem';
import { tiles } from './tiles';
import type { TextureGenerator } from './TextureGenerator';

export const ROCK_GLSL = /* glsl */`
  uniform sampler2D tMacro, tMeso, tMicro, tGravel, tGround;
  uniform vec3 uBasalt, uAsh, uRust, uSand, uStone, uMoss, uSnow, uSnowShade;
  #ifdef COLUMN
    varying float vColumn;
  #endif
  varying vec3 vGlobal, vGround; // vGround: pantai, lumut, tinggi di atas garis salju

  // Triplanar: proyeksi dari sumbu X, Y, Z dengan bobot normal dunia. Sumbu berbobot nol dilewati.
  vec4 triplanar(sampler2D map, float scale, vec3 w, vec3 dx, vec3 dy, out vec3 bump) {
    vec3 p = vGlobal * scale; dx *= scale; dy *= scale;
    #ifdef COLUMN // serat batu memanjang vertikal, berbeda di tiap kolom
      p.y = p.y * .2 + vColumn; dx.y *= .2; dy.y *= .2;
    #endif
    vec4 sum = vec4(0.); bump = vec3(0.);
    if (w.x > 0.) { vec4 s = textureGrad(map, p.zy, dx.zy, dy.zy); sum += s * w.x; s.xy = s.xy * 2. - 1.; bump += w.x * vec3(0., s.y, s.x); }
    if (w.y > 0.) { vec4 s = textureGrad(map, p.xz, dx.xz, dy.xz); sum += s * w.y; s.xy = s.xy * 2. - 1.; bump += w.y * vec3(s.x, 0., s.y); }
    if (w.z > 0.) { vec4 s = textureGrad(map, p.xy, dx.xy, dy.xy); sum += s * w.z; s.xy = s.xy * 2. - 1.; bump += w.z * vec3(s.x, s.y, 0.); }
    return sum;
  }`;

export const ROCK_SURFACE = () => /* glsl */`
  vec3 tint = diffuseColor.rgb, N = normalize(inverseTransformDirection(normal, viewMatrix));
  float dist = length(vViewPosition);
  vec3 w = max(abs(N) - ${CONFIG.graphics.simpleRock ? '.5' : '.36'}, 0.); w *= w; w /= w.x + w.y + w.z;
  vec3 dx = dFdx(vGlobal), dy = dFdy(vGlobal), bump, b;

  // Tiga skala batu: macro selalu, meso (ubinnya membesar di kejauhan), micro hanya di dekat kamera.
  vec4 macro = triplanar(tMacro, ${tiles(170)}, w, dx, dy, b); bump = b * .55;
  ${CONFIG.graphics.simpleRock
    ? 'float far = step(95., dist), near = 0.;' // satu skala saja per piksel, tanpa serat halus
    : 'float far = smoothstep(70., 280., dist), near = 1. - smoothstep(14., 55., dist);'}
  vec4 meso = vec4(0.);
  if (far < 1.) { meso += triplanar(tMeso, ${tiles(13)}, w, dx, dy, b) * (1. - far); bump += b * 1.15 * (1. - far); }
  if (far > 0.) { meso += triplanar(tMeso, ${tiles(71)}, w, dx, dy, b) * far; bump += b * .9 * far; }
  vec4 micro = vec4(0., 0., .5, .85);
  if (near > 0.) { micro = mix(micro, triplanar(tMicro, ${tiles(2.3)}, w, dx, dy, b), near); bump += b * .7 * near; }

  vec3 albedo = mix(uBasalt, uAsh, smoothstep(.2, 1., meso.b * .7 + macro.b * .5));
  albedo = mix(albedo, uRust, smoothstep(.5, .75, macro.a) * .35);
  albedo *= (.6 + .8 * micro.b) * tint;
  float occlusion = mix(.4, 1., smoothstep(.05, .5, meso.b)) * mix(.75, 1., smoothstep(.2, .5, micro.b));
  float rough = clamp(mix(meso.a, micro.a, near * .5), .6, 1.);
  vec3 bumped = normalize(N + bump);

  vec4 soft = textureGrad(tGround, vGlobal.xz * ${tiles(9)}, dx.xz * ${tiles(9)}, dy.xz * ${tiles(9)});
  vec3 softBump = vec3(soft.x * 2. - 1., 0., soft.y * 2. - 1.);

  // Lumut tumbuh di permukaan landai, menyisakan batu yang menonjol.
  float moss = smoothstep(.35, .65, vGround.y + (soft.b - meso.b) * .7) * smoothstep(.62, .84, bumped.y);
  albedo = mix(albedo, uMoss * (.45 + soft.b * .7 + soft.a * .5), moss);
  bump = mix(bump, softBump * 1.3 + bump * .25, moss); rough = mix(rough, .95, moss); occlusion = mix(occlusion, .75 + soft.b * .3, moss);

  // Pantai: kerikil dan pasir.
  if (vGround.x > .01) {
    vec4 g = textureGrad(tGravel, vGlobal.xz * ${tiles(4.6)}, dx.xz * ${tiles(4.6)}, dy.xz * ${tiles(4.6)});
    float beach = smoothstep(.3, .7, vGround.x + (g.b - meso.b) * .5);
    vec3 shore = mix(uSand, uStone * (.4 + g.a * 1.1), smoothstep(.18, .42, g.b + macro.b * .25 - .1));
    albedo = mix(albedo, shore * (.45 + .75 * g.b), beach);
    bump = mix(bump, vec3(g.x * 2. - 1., 0., g.y * 2. - 1.) * 1.1, beach); rough = mix(rough, .88, beach); occlusion = mix(occlusion, smoothstep(-.1, .4, g.b), beach);
  }

  ${SnowSystem.GLSL}

  // Batu basah di garis air: lebih gelap dan mengilap.
  float wet = smoothstep(.75, .1, vGlobal.y + (macro.b - .5) * .6);
  albedo *= mix(1., .5, wet); rough = mix(rough, .5, wet * .85);

  diffuseColor.rgb = albedo;
  roughnessFactor = rough;
  normal = normalize((viewMatrix * vec4(normalize(N + bump), 0.)).xyz);`;

export class MaterialLibrary {
  waterMap: THREE.DataTexture;
  smokeMap: THREE.DataTexture;
  rock: THREE.MeshStandardMaterial;
  column: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  foliage: THREE.MeshStandardMaterial;
  hull: THREE.MeshPhysicalMaterial;
  trim: THREE.MeshPhysicalMaterial;
  metal: THREE.MeshStandardMaterial;
  enemy: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  debris: THREE.MeshStandardMaterial;
  glow: THREE.MeshBasicMaterial;

  constructor(textures: TextureGenerator) {
    const color = (c: number) => ({ value: new THREE.Color(c) }), map = (t: THREE.Texture) => ({ value: t });
    this.waterMap = textures.water();
    this.smokeMap = textures.smoke();
    const uniforms = {
      tMacro: map(textures.rockMacro()), tMeso: map(textures.rockMeso()), tMicro: map(textures.rockMicro()), tGravel: map(textures.gravel()), tGround: map(textures.ground()),
      uBasalt: color(COLOR.basalt), uAsh: color(COLOR.ash), uRust: color(COLOR.rust), uSand: color(COLOR.sand), uStone: color(COLOR.stone), uMoss: color(COLOR.moss),
      uSnow: color(COLOR.snow), uSnowShade: color(COLOR.snowShade),
    };
    const rock = (flatShading: boolean, column = false) => {
      const m = new THREE.MeshStandardMaterial({ flatShading, metalness: 0 });
      if (column) m.defines = { ...m.defines, COLUMN: '' };
      m.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        AtmosphericScattering.apply(shader);
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>
            varying vec3 vGlobal, vGround;
            #ifdef COLUMN
              varying float vColumn;
            #endif
            #ifndef USE_INSTANCING
              attribute vec3 aGround;
            #endif`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            // Koordinat dalam periode dunia (sebelum chunk digeser), jadi tekstur tidak pernah bergeser.
            #ifdef USE_INSTANCING
              vGlobal = (instanceMatrix * vec4(position, 1.)).xyz; vGround = vec3(0., .5, -999.);
            #endif
            #ifdef COLUMN
              vColumn = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 4.1414))) * 437.58) * 8.;
            #endif
            #ifdef USE_INSTANCING
            #else
              vGlobal = position; vGround = aGround;
            #endif`);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', `#include <common>\n${ROCK_GLSL}`)
          .replace('#include <normal_fragment_maps>', ROCK_SURFACE())
          .replace('#include <aomap_fragment>', `
            reflectedLight.indirectDiffuse *= occlusion; reflectedLight.indirectSpecular *= occlusion * occlusion;
            reflectedLight.directDiffuse *= mix(1., occlusion, .45);
            reflectedLight.directSpecular = min(reflectedLight.directSpecular * .5, vec3(.35)); // redam silau saat menghadap matahari`);
      };
      return m;
    };
    this.rock = rock(false);  // terrain
    this.column = rock(true, true); // kolom basal (instanced)
    this.stone = rock(true);        // batu lepas (instanced)
    this.foliage = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    this.foliage.onBeforeCompile = AtmosphericScattering.apply;

    const paint = textures.hullPaint(), machined = textures.machined();
    this.hull = new THREE.MeshPhysicalMaterial({
      map: paint.map, normalMap: paint.normal, roughnessMap: paint.surface, metalnessMap: paint.surface, roughness: 1, metalness: 0.9,
      clearcoat: 1, clearcoatRoughness: 0.07,
    });
    this.trim = new THREE.MeshPhysicalMaterial({ vertexColors: true, normalMap: machined.normal, normalScale: new THREE.Vector2(0.15, 0.15), roughness: 0.38, metalness: 0.7, clearcoat: 0.8, clearcoatRoughness: 0.12 });
    this.metal = new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: machined.normal, roughnessMap: machined.surface, metalnessMap: machined.surface, roughness: 1, metalness: 1 });
    this.enemy = new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: machined.normal, normalScale: new THREE.Vector2(0.4, 0.4), roughness: 0.42, metalness: 0.65 });
    this.glass = new THREE.MeshPhysicalMaterial({ color: COLOR.cockpit, roughness: 0.04, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true });
    this.glass.onBeforeCompile = shader => { // makin miring sudut pandang, makin memantul dan makin pekat
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        diffuseColor.a = mix(.58, .98, pow(1. - abs(dot(normal, normalize(vViewPosition))), 2.5));
        #include <opaque_fragment>`);
    };
    this.debris = new THREE.MeshStandardMaterial({ color: COLOR.enemyTrim, flatShading: true, roughness: 0.6, metalness: 0.3 });
    for (const m of [this.hull, this.trim, this.metal, this.enemy]) m.onBeforeCompile = AtmosphericScattering.apply;
    this.glow = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.glow.color.setScalar(2.4); // emisif HDR
    if (!ScreenPass.environment) for (const m of [this.hull, this.trim, this.metal, this.enemy]) m.metalness = 0.25; // logam tanpa environment map akan hitam
    if (CONFIG.graphics.simpleRock) for (const m of [this.hull, this.trim, this.glass]) m.clearcoat = 0;
    ObjectMaskPass.protect(this.hull, this.trim, this.metal, this.glass, this.enemy, this.glow);
  }

  /** Pantulan dinamis untuk permukaan mengilap di sekitar kapal. */
  setReflection(texture: THREE.Texture | null) {
    for (const m of [this.hull, this.trim, this.metal, this.glass]) m.envMap = texture;
    this.hull.envMapIntensity = this.trim.envMapIntensity = 1.15; this.metal.envMapIntensity = 1.3; this.glass.envMapIntensity = 1.5;
  }
}
