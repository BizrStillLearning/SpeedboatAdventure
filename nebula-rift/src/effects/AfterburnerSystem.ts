import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { clamp } from '../core/math';
import { ScreenPass } from '../rendering/ScreenPass';
import { ParticleLightingSystem } from './ParticleLightingSystem';
import type { Speedboat } from '../player/Speedboat';
import type { EffectsManager } from './EffectsManager';

/*
 * AFTERBURNER SYSTEM: lidah api dua mesin, percikan energi, dan uap tipis.
 */
export class AfterburnerSystem {
  fx: EffectsManager;
  boat: Speedboat;
  debt = 0;
  power: { value: number; };
  point: THREE.Vector3;
  velocity: THREE.Vector3;
  mesh: THREE.Mesh<THREE.BufferGeometry<THREE.NormalBufferAttributes, THREE.BufferGeometryEventMap>, THREE.ShaderMaterial, THREE.Object3DEventMap>;

  constructor(fx: EffectsManager, boat: Speedboat) {
    this.fx = fx; this.boat = boat;
    this.power = { value: 1 };
    this.point = new THREE.Vector3(); this.velocity = new THREE.Vector3();
    // Dua lembar per mesin: selubung luar dan inti. Shader merentangkannya dari nozel dan memutarnya ke kamera.
    const corner = [], nozzle = [], index = [];
    for (const side of [-1, 1]) for (const core of [0, 1]) {
      const n = corner.length / 3;
      for (const [u, v] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { corner.push(u, v, core); nozzle.push(side * 1.68, 0.74, -5.72); }
      index.push(n, n + 1, n + 2, n + 1, n + 3, n + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(corner, 3));
    g.setAttribute('aNozzle', new THREE.Float32BufferAttribute(nozzle, 3));
    g.setIndex(index);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...fx.lighting.uniforms, uPower: this.power }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aNozzle; uniform float uTime, uPower; varying vec3 vFlame; varying float vDepth;
        void main() {
          float core = position.z, beat = 1. + .07 * sin(uTime * 61.) + .05 * sin(uTime * 97. + core * 2.); // kedip sama di kedua mesin
          float reach = mix(4.1, 2.3, core) * uPower * beat, width = mix(.6, .27, core) * (.8 + .2 * uPower);
          vec4 a = modelViewMatrix * vec4(aNozzle, 1.), b = modelViewMatrix * vec4(aNozzle - vec3(0., 0., reach), 1.);
          vec2 along = b.xy / b.z - a.xy / a.z; along = -along / max(length(along), 1e-5);
          vec4 p = mix(a, b, position.y);
          p.xy += along * width * (position.y * 1.2 - .45) + vec2(-along.y, along.x) * width * position.x;
          vFlame = vec3(position.x * sign(aNozzle.x), position.y, core); // noise dicerminkan supaya kedua mesin simetris
          vDepth = -p.z;
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: `
        ${ParticleLightingSystem.DEPTH}
        uniform sampler2D tNoise; uniform float uTime, uPower; varying vec3 vFlame; varying float vDepth;
        void main() {
          float v = vFlame.y, n = texture2D(tNoise, vec2(vFlame.x * .16 + .3, v * .55 + uTime * 2.3)).b, m = texture2D(tNoise, vec2(vFlame.x * .4, v * 1.1 + uTime * 3.7)).a;
          float x = abs(vFlame.x + (n - .5) * 1.1 * v), taper = mix(1., .16, smoothstep(.15, 1., v)) * sqrt(smoothstep(-.02, .16, v));
          float body = smoothstep(1., 0., x / max(taper, .02)) * (1. - smoothstep(.45, 1., v + (m - .5) * .5));
          float heat = body * (1.12 - v * 1.05);
          vec3 color = mix(vec3(.01, .05, .42), vec3(.015, .22, 1.), smoothstep(.05, .4, heat)); // biru tua ke biru
          color = mix(color, vec3(.05, 1., 1.7), smoothstep(.35, .75, heat));                        // cyan terang
          color = mix(color, vec3(2., 3.6, 4.), smoothstep(.55, 1., heat) * vFlame.z);            // inti putih cyan
          color *= 1. + vFlame.z * .8 * pow(.5 + .5 * cos(v * 24.), 3.) * (1. - v);                // simpul tekanan di inti
          gl_FragColor = vec4(${ScreenPass.encode('(color * body * uPower * softDepth(vDepth - .15, .45))')}, 1.);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.matrixWorldAutoUpdate = false;
    this.mesh.matrixWorld = boat.group.matrixWorld; // menempel pada kapal, tetapi digambar di pass partikel agar tepinya lembut di air
  }

  update(dt: number) {
    const { fx, boat, point, velocity } = this, { random, time } = fx, thrust = boat.speed / CONFIG.boatSpeed;
    this.power.value = clamp(thrust ** 2.2, 0.35, 1.35);
    boat.engineLight.intensity = 1.1 * this.power.value * (1 + 0.1 * Math.sin(time * 61));
    boat.group.updateMatrixWorld();
    velocity.set(0, 0, 1).transformDirection(boat.group.matrixWorld).multiplyScalar(boat.speed);
    for (let n = fx.meter(this, dt * 34 * this.power.value); n > 0; n--) {
      const out = random() * 5 - 1.5, up = random() * 4 - 1, back = 0.35 + random() * 0.35, size = 0.025 + random() * 0.04, smoke = random() < 0.4;
      for (const side of [-1, 1]) { // pasangan bercermin
        point.set(side * 1.68, 0.74, -6.2).applyMatrix4(boat.group.matrixWorld);
        const vx = velocity.x * back + velocity.z / boat.speed * out * side, vz = velocity.z * back - velocity.x / boat.speed * out * side;
        fx.glow.spawn('energy', time, point, vx, up, vz, 0.25 + size * 5, size, this.power.value);
        if (smoke) fx.haze.spawn('exhaust', time, point, velocity.x * 0.55, 0.8, velocity.z * 0.55, 0.9, 0.5);
      }
    }
  }
}
