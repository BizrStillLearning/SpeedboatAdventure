import * as THREE from 'three';
import { merge } from '../core/geometry';
import { TAU, rand } from '../core/math';
import type { Rules } from '../combat/difficulty';
import type { EnemyKind, EnemyModel, EnemyState } from '../core/types';
import type { MaterialLibrary } from '../world/MaterialLibrary';

export class EnemyUnit {
  kind: EnemyKind;
  model: EnemyModel;
  group: THREE.Group<THREE.Object3DEventMap>;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  alive: boolean;
  wreck: number;
  state: EnemyState;
  attacker: boolean;
  rules: Rules;
  maxHealth: number;
  health: number;
  age: number;
  phase: number;
  cooldown: number;
  numb: number;
  flash: number;
  debt: number;
  clock: number;
  z = 0; lat = 0; y = 0;
  slot = 0;
  shots = 0; trigger = 0;           // sisa tembakan dalam satu serangan
  stagger = 0; wary = 0; dodge = 0;  // jeda reaksi dan arah menghindar
  fall = 0; tumble = 0;              // gerak bangkai

  constructor(kind: EnemyKind, model: EnemyModel, scene: THREE.Scene) {
    this.kind = kind; this.model = model; this.group = model.group;
    this.group.rotation.order = 'YXZ';
    this.position = new THREE.Vector3(); this.velocity = new THREE.Vector3();
    scene.add(this.group);
    this.retire();
  }

  retire() { this.alive = this.group.visible = false; this.wreck = 0; this.state = 'idle'; this.attacker = false; }

  spawn(rules: Rules) {
    this.rules = rules;
    this.maxHealth = this.health = this.kind.health * rules.health;
    this.alive = this.group.visible = this.model.glow.visible = true;
    this.wreck = 0; this.age = 0; this.phase = rand(0, TAU); this.cooldown = rand(0.5, 1.6); this.numb = 0; this.flash = 0; this.debt = 0;
    this.enter('idle');
  }

  enter(state: EnemyState) { this.state = state; this.clock = 0; }

  static assemble(parts: THREE.BufferGeometry[], glow: THREE.BufferGeometry[], materials: MaterialLibrary) {
    const body = new THREE.Mesh(merge(parts), materials.enemy);
    body.castShadow = body.receiveShadow = true;
    return [body, new THREE.Mesh(merge(glow), materials.glow)];
  }
}
