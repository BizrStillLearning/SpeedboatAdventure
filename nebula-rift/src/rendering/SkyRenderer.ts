import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { ScreenPass } from './ScreenPass';
import { REFLECTED } from '../core/geometry';
import { AtmosphericScattering } from './AtmosphericScattering';

/*
 * SKY RENDERER: kubah langit dari tekstur scattering, piringan matahari, awan.
 */
export class SkyRenderer {
  disk: { value: number; };
  ground: { value: number; };
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial, THREE.Object3DEventMap>;
  scene: THREE.Scene<THREE.Object3DEventMap>;
  environment: THREE.WebGLCubeRenderTarget;

  constructor(scene: THREE.Scene) {
    this.disk = { value: 1 }; this.ground = { value: 0 };
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 24), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { ...AtmosphericScattering.UNIFORMS, uDisk: this.disk, uGround: this.ground },
      vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `
        #include <common>
        uniform float uDisk, uGround; varying vec3 vDir; ${AtmosphericScattering.GLSL}
        float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float vnoise(vec2 p) {
          vec2 i = floor(p), f = fract(p); f *= f * (3. - 2. * f);
          return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
        }
        float fbm(vec2 p) { float s = 0., a = .5; for (int i = 0; i < ${CONFIG.graphics.cloudOctaves}; i++) { s += a * vnoise(p); p = p * 2.03 + 17.; a *= .5; } return s; }
        void main() {
          vec3 d = normalize(vDir), c = skyColor(d);
          float mu = dot(d, uSunDir);
          // Awan tinggi tipis: disinari matahari dari bawah, sisi jauh mengambil warna langit.
          vec2 p = d.xz / (abs(d.y) + .14) * vec2(.8, 1.7);
          float body = ${CONFIG.graphics.simpleAir ? 'fbm(p + 20.) + .12' : 'fbm(p + fbm(p * 1.7) * .9 + 20.)'}, cloud = smoothstep(.45, .85, body) * smoothstep(.05, .28, d.y);
          vec3 cloudLight = uSunLight * (.16 + .55 * pow(max(mu, 0.), 5.)) + skyColor(vec3(0., 1., 0.)) * .9;
          c = mix(c, cloudLight, cloud * .7);
          // Piringan matahari dengan penggelapan tepi, terang HDR sehingga bloom muncul alami.
          float r = acos(clamp(mu, -1., 1.)) / ${CONFIG.sun.radius.toFixed(4)};
          float disk = smoothstep(1., .86, r) * (.55 + .45 * sqrt(max(0., 1. - r * r)));
          c += uSunLight * disk * 42. * uDisk * (1. - cloud * .75);
          c = mix(c, vec3(.018, .032, .036), uGround * smoothstep(.02, -.12, d.y));
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 50; // setelah semua objek padat, jadi hanya piksel yang terlihat yang dihitung
    this.mesh.layers.enable(REFLECTED);
    this.scene = scene;
    scene.add(this.mesh);
  }

  /** Environment map dasar dari langit procedural. Piringan matahari dimatikan: cahayanya sudah diwakili DirectionalLight. */
  buildEnvironment(renderer: THREE.WebGLRenderer) {
    if (!ScreenPass.environment) return; // cahaya hemisfer menggantikannya
    this.disk.value = 0; this.ground.value = 1;
    this.mesh.position.set(0, 0, 0);
    const pmrem = new THREE.PMREMGenerator(renderer), old = this.environment;
    this.environment = pmrem.fromScene(new THREE.Scene().add(this.mesh), 0, 1, 2000);
    pmrem.dispose(); old?.dispose();
    this.disk.value = 1; this.ground.value = 0;
    this.scene.add(this.mesh);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 1.4;
  }
}
