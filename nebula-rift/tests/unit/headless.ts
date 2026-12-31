import * as THREE from 'three';
import { ScoreManager } from '../../src/combat/ScoreManager';
import { WaveManager } from '../../src/combat/WaveManager';
import { CONFIG } from '../../src/core/config';
import { Game } from '../../src/core/Game';
import { GameState } from '../../src/core/GameState';
import { clamp } from '../../src/core/math';
import type { Controls, StateName } from '../../src/core/types';
import { EnemyManager } from '../../src/enemy/EnemyManager';
import { EnemyTank } from '../../src/enemy/EnemyTank';
import { EnemyWeaponSystem } from '../../src/enemy/EnemyWeaponSystem';
import { MissileWarningSystem } from '../../src/enemy/MissileWarningSystem';
import { ArmorSystem } from '../../src/player/ArmorSystem';
import { CameraController } from '../../src/player/CameraController';
import { FlareSystem } from '../../src/player/FlareSystem';
import { PlayerWeaponSystem } from '../../src/player/PlayerWeaponSystem';
import { Speedboat } from '../../src/player/Speedboat';
import { SpeedboatController } from '../../src/player/SpeedboatController';
import { NoiseGenerator } from '../../src/world/NoiseGenerator';
import { RiverPath } from '../../src/world/RiverPath';
import { SnowSystem } from '../../src/world/SnowSystem';
import { TerrainGenerator } from '../../src/world/TerrainGenerator';

/** Objek yang menerima pemanggilan apa pun: pengganti efek, suara, dan layar. */
const silent = (own: object = {}): any => new Proxy(function () {}, {
  get: (_, key) => key in own ? (own as any)[key] : key === Symbol.toPrimitive ? () => 0 : silent(),
  apply: () => 0, set: () => true,
});

export class MemoryStorage {
  data = new Map<string, string>();
  read(key: string) { return this.data.get(key) ?? null; }
  write(key: string, value: string) { this.data.set(key, value); }
}

/** Game sungguhan dengan langkah, aturan, AI, dan tabrakan asli. Hanya grafis, suara, dan HUD yang diganti. */
export function headlessGame() {
  const game = Object.create(Game.prototype) as Game, scene = new THREE.Scene(), noise = new NoiseGenerator(CONFIG.seed, CONFIG.period), path = new RiverPath(noise, CONFIG.period);
  const materials: any = new Proxy({}, { get: (own: any, key) => own[key] ??= new THREE.MeshStandardMaterial() });
  const terrain = new TerrainGenerator(noise, path, new SnowSystem(noise), materials), hands: Controls = { steer: 0, throttle: 0 }, signals: string[] = [];
  Object.assign(game, {
    scene, noise, path, time: 0, reason: '', record: false, asleep: false, lost: false, platform: new MemoryStorage(),
    world: { terrain, update() {} }, effects: silent({ signal: (type: string) => signals.push(type), v2: new THREE.Vector3() }), hud: silent(), audio: silent(), lighting: silent(), post: silent(),
    input: { read: () => hands, clear: () => Object.assign(hands, { steer: 0, throttle: 0 }) }, quality: silent(), screens: silent(), settings: silent(),
  });
  game.state = new GameState((name: StateName, from: StateName) => game.onState(name, from));
  game.boat = new Speedboat(scene, path, materials);
  game.camera = new CameraController(path, terrain);
  game.controller = new SpeedboatController(game.boat, path);
  game.enemies = new EnemyManager(game, scene, materials); game.arsenal = new EnemyWeaponSystem(game, scene, materials);
  game.weapon = new PlayerWeaponSystem(game, scene); game.flares = new FlareSystem(game, scene); game.warning = new MissileWarningSystem(game);
  game.armor = new ArmorSystem(); game.score = new ScoreManager(game.platform); game.waves = new WaveManager(game);
  game.restart();

  const run = (seconds: number, each?: (t: number) => unknown, fps = 60) => {
    for (let i = 0; i < seconds * fps; i++) { game.step(1 / fps); if (each?.(i / fps)) return i / fps; }
    return Infinity;
  };
  /** Kemudi yang mengikuti tengah sungai. */
  const hold = (lat = 0) => clamp((lat - game.boat.lat) * 0.1 - game.boat.yaw * 1.5 + path.sample(game.boat.z).curve * 30, -1, 1);
  return { game, hands, run, hold, signals };
}

/** Pemain otomatis: mengikuti sungai, mendekati target, mengelak, dan melepas flare pada waktunya. */
export function pilot(game: Game, hands: Controls, hold: (lat: number) => number) {
  const { boat, warning, weapon } = game, missile = [...warning.threats].sort((a, b) => a.distance! - b.distance!)[0], time = missile ? missile.distance! / (missile.speed + boat.speed) : 9;
  if (time < 1 && time > 0.75 && game.flares.count && !game.flares.flares.some(f => f.life > 2)) game.flares.release();
  if (time < 0.85) { hands.steer = boat.lat > 0 ? -1 : 1; hands.throttle = 0; return; }
  hands.steer = hold(clamp(weapon.target ? weapon.target.lat * 0.5 : 0, -9, 9)); hands.throttle = weapon.target instanceof EnemyTank ? -1 : 0;
}
