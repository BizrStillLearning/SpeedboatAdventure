import * as THREE from 'three';
import { AudioManager } from '../audio/AudioManager';
import { ScoreManager } from '../combat/ScoreManager';
import { WaveManager } from '../combat/WaveManager';
import { CONFIG } from './config';
import { GameState } from './GameState';
import { breathe, clamp } from './math';
import { EffectsManager } from '../effects/EffectsManager';
import { EnemyManager } from '../enemy/EnemyManager';
import { EnemyWeaponSystem } from '../enemy/EnemyWeaponSystem';
import { MissileWarningSystem } from '../enemy/MissileWarningSystem';
import { InputManager } from '../input/InputManager';
import { KeyboardInput } from '../input/KeyboardInput';
import { TouchInput } from '../input/TouchInput';
import { HUD } from '../interface/HUD';
import { Screens } from '../interface/Screens';
import { SettingsPanel } from '../interface/SettingsPanel';
import { ArmorSystem } from '../player/ArmorSystem';
import { CameraController } from '../player/CameraController';
import { FlareSystem } from '../player/FlareSystem';
import { PlayerWeaponSystem } from '../player/PlayerWeaponSystem';
import { Speedboat } from '../player/Speedboat';
import { SpeedboatController } from '../player/SpeedboatController';
import { AdaptiveQualityManager } from '../quality/AdaptiveQualityManager';
import { FramePacer } from '../quality/FramePacer';
import { ResolutionScaler } from '../quality/ResolutionScaler';
import { CinematicPostProcessing } from '../rendering/CinematicPostProcessing';
import { LightingSystem } from '../rendering/LightingSystem';
import { ScreenPass } from '../rendering/ScreenPass';
import { MaterialLibrary } from '../world/MaterialLibrary';
import { NoiseGenerator } from '../world/NoiseGenerator';
import { RiverPath } from '../world/RiverPath';
import { TextureGenerator } from '../world/TextureGenerator';
import { WorldManager } from '../world/WorldManager';
import type { DamageSource, Enemy, StateName } from './types';
import type { Action } from '../input/InputManager';
import type { Platform } from '../platform/Platform';
import type { Levels } from '../quality/AdaptiveQualityManager';
import type { DeviceProfileManager } from '../quality/DeviceProfileManager';
import type { GraphicsCapabilities } from '../quality/GraphicsCapabilityDetector';

/** Menyusun semua sistem dan menjalankan loop. Sama persis di web dan Android; perbedaannya masuk lewat Platform dan InputManager. */
export class Game {
  renderer: THREE.WebGLRenderer;
  post: CinematicPostProcessing;
  scene = new THREE.Scene();
  noise = new NoiseGenerator(CONFIG.seed, CONFIG.period);
  path = new RiverPath(this.noise, CONFIG.period);
  state = new GameState((name, from) => this.onState(name, from));
  audio: AudioManager;
  materials: MaterialLibrary;
  lighting: LightingSystem;
  world: WorldManager;
  boat: Speedboat;
  camera: CameraController;
  controller: SpeedboatController;
  effects: EffectsManager;
  enemies: EnemyManager;
  arsenal: EnemyWeaponSystem;
  weapon: PlayerWeaponSystem;
  flares: FlareSystem;
  warning: MissileWarningSystem;
  armor: ArmorSystem;
  score: ScoreManager;
  waves: WaveManager;
  hud: HUD;
  screens: Screens;
  settings: SettingsPanel;
  input: Pick<InputManager, 'read' | 'clear'>;
  quality: AdaptiveQualityManager;
  scaler: ResolutionScaler;
  pacer = new FramePacer();
  time = 0;
  reason = '';
  record = false;
  /** Aplikasi di latar belakang atau konteks GPU hilang: tidak ada yang digambar. */
  asleep = false;
  lost = false;

  constructor(private stage: HTMLElement, readonly platform: Platform, private capabilities: GraphicsCapabilities, private profiles: DeviceProfileManager) {
    const { graphics } = CONFIG;
    if (!capabilities.hdr) ScreenPass.useLdr();
    const renderer = this.renderer = new THREE.WebGLRenderer({ // antialias dan depth ada di render target, bukan di kanvas
      powerPreference: 'high-performance', antialias: false, depth: false, stencil: false, alpha: false, precision: capabilities.highp ? 'highp' : 'mediump',
    });
    renderer.shadowMap.enabled = graphics.shadowMap > 0;
    this.post = new CinematicPostProcessing(renderer, Math.min(graphics.samples, capabilities.maxSamples));
    this.scaler = new ResolutionScaler(graphics, Math.min(capabilities.maxSize, renderer.capabilities.maxTextureSize));
    const steps: Levels = {
      resolution: graphics.resolutions.length - 1, shadows: graphics.shadowMap ? 2 : 0, particles: 2, reflection: graphics.reflection && capabilities.hdr ? 2 : 0,
      post: graphics.blurSamples ? 2 : 0, terrain: Math.min(2, graphics.coarseFrom), vegetation: 2,
    };
    this.quality = new AdaptiveQualityManager(steps, levels => this.applyQuality(levels), () => this.onOverload());
    stage.prepend(renderer.domElement);
  }

  /** Dunia berhenti: tidak ada langkah simulasi, dan semua suara permainan dibekukan. */
  get paused() { return this.state.is('paused', 'over'); }

  async load(onProgress: (label: string, done: number) => void) {
    const { scene, path, renderer, stage, platform } = this;
    this.audio = new AudioManager(this); // sintesis suara berjalan di thread audio sementara dunia dibangun
    onProgress('Membuat tekstur', 0);
    await breathe();
    const textures = new TextureGenerator(CONFIG.seed, Math.min(CONFIG.graphics.name === 'low' ? 1 : 4, renderer.capabilities.getMaxAnisotropy()));
    this.materials = new MaterialLibrary(textures);
    this.lighting = new LightingSystem(scene, renderer, path);
    this.world = new WorldManager(scene, this.noise, path, this.materials);
    onProgress('Menghitung bayangan pegunungan', 0);
    await breathe();
    this.lighting.bakeTerrainShadow(this.world.terrain.heightGrid());
    this.world.chunks.push(this.world.buildChunk(0)); // satu chunk cukup untuk mengenal semua jenis material
    this.boat = new Speedboat(scene, path, this.materials);
    this.camera = new CameraController(path, this.world.terrain);
    this.controller = new SpeedboatController(this.boat, path);
    this.effects = new EffectsManager({ scene, path, camera: this.camera, materials: this.materials, lighting: this.lighting, post: this.post, renderer, boat: this.boat, water: this.world.water });
    this.effects.signal = (type, data) => this.audio.signal(type, data);
    this.enemies = new EnemyManager(this, scene, this.materials);
    this.arsenal = new EnemyWeaponSystem(this, scene, this.materials);
    this.weapon = new PlayerWeaponSystem(this, scene);
    this.flares = new FlareSystem(this, scene);
    this.warning = new MissileWarningSystem(this);
    this.armor = new ArmorSystem(); this.score = new ScoreManager(platform); this.waves = new WaveManager(this);
    const reflection = this.lighting.cubeTarget?.texture ?? null;
    if (reflection) { this.materials.setReflection(reflection); if (!CONFIG.graphics.simpleWater) this.world.water.material.envMap = reflection; }
    // Shader dikompilasi paralel oleh driver sementara CPU membangun terrain.
    const compiled = this.compileShaders();
    await this.world.load(done => onProgress('Membentuk sungai dan pegunungan', done));
    onProgress('Menyiapkan material', 1);
    await compiled;
    this.hud = new HUD(stage);
    this.screens = new Screens(stage, { onPlay: () => this.start(), onResume: () => this.resume(), onRestart: () => this.restart(), onPause: () => this.pause() });
    this.settings = new SettingsPanel(stage, this.audio);
    this.connectInput();
    this.connectPlatform();
    this.clear();
    this.onState('menu');
    this.step(1 / 60);
    this.lighting.captureAll(this.boat);
    if (this.profiles.halfRate(this.capabilities)) this.halveRate();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(stage);
  }

  connectInput() {
    const use = (device: 'touch' | 'keys') => () => { this.stage.dataset.input = device; }, dispatch = (action: Action) => this.perform(action);
    use(matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys')();
    this.input = new InputManager([new KeyboardInput(dispatch, use('keys')), new TouchInput(this.stage, dispatch, use('touch'))]);
  }

  /** Perintah sekali tekan dari alat mana pun. false = tidak berlaku pada keadaan sekarang. */
  perform(action: Action): boolean {
    switch (action) {
      case 'flare': return this.state.is('playing') && this.flares.release();
      case 'pause': return this.pause() || this.resume(); // di layar awal dan akhir keduanya menolak, jadi Space menekan tombol yang terfokus
      case 'restart': return !this.state.is('menu') && this.restart();
      case 'mute': this.settings.mute(!this.audio.muted); return true;
      case 'close': this.settings.open(false); return true;
    }
  }

  connectPlatform() {
    const away = () => this.pause('Permainan dijeda karena jendela tidak aktif.');
    matchMedia('(orientation: portrait) and (pointer: coarse)').addEventListener('change', e => { if (e.matches) away(); }); // layar tertutup pesan #rotate
    this.platform.watch({
      inactive: away,
      background: () => { away(); this.asleep = true; this.audio.sleep(); },
      foreground: () => { this.asleep = false; this.audio.wake(); }, // tetap dijeda sampai pemain menekan Lanjutkan
      back: () => {
        if (!this.settings.panel.hidden) { this.settings.open(false); return true; }
        return this.pause();
      },
    });
    // Android dapat mengambil kembali memori GPU. Three.js mengunggah ulang geometri dan tekstur; hasil render harus dibuat lagi.
    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', () => { this.lost = true; this.pause('Memori grafis diambil sistem.'); });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.setSun(); this.resize(); });
  }

  compileShaders() {
    this.renderer.setRenderTarget(this.post.target); // layar dan pantulan sama-sama keluaran linear, jadi cukup satu varian
    const compiled = Promise.all([this.scene, this.effects.overlay].map(s => this.renderer.compileAsync(s, this.camera.view)));
    this.renderer.setRenderTarget(null);
    return compiled;
  }

  /** Contoh dari console: game.setSun({ elevation: 4 }) */
  setSun(sun: Partial<typeof CONFIG.sun> = {}, atmosphere: Partial<typeof CONFIG.atmosphere> = {}) {
    this.lighting.setSun(Object.assign(CONFIG.sun, sun), Object.assign(CONFIG.atmosphere, atmosphere));
    this.effects.lighting.sync(this.lighting);
    this.lighting.captureAll(this.boat);
  }

  resize() {
    const w = this.stage.clientWidth, h = this.stage.clientHeight;
    if (!w || !h || this.lost) return;
    const { width, height } = this.scaler.measure(w, h, devicePixelRatio);
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.post.setSize(width, height);
    this.camera.resize(w / h);
    this.effects.lighting.resize(width, height, this.camera.view);
    this.post.render(this.scene, this.camera.view);
    if (this.stage.dataset.input === 'touch' && h > w) this.pause('Putar perangkat ke posisi mendatar.');
  }

  /** Dipanggil AdaptiveQualityManager. Semua pengatur di sini murni tampilan. */
  applyQuality(levels: Levels) {
    const { graphics } = CONFIG, scale = graphics.resolutions[levels.resolution];
    this.lighting.setShadowLevel(levels.shadows);
    this.effects.density = graphics.particles * [1, 0.7, 0.45][levels.particles];
    this.lighting.interval = [2, 6, 0][levels.reflection];
    this.post.setLevel(levels.post);
    this.world.coarseFrom = Math.max(0, graphics.coarseFrom - levels.terrain * (graphics.coarseFrom > 2 ? 2 : 1));
    this.world.vegetation.densityScale = [1, 0.6, 0.35][levels.vegetation];
    if (scale !== this.scaler.scale) { this.scaler.scale = scale; this.resize(); }
  }

  /** Semua sudah diturunkan dan 60 fps tetap tidak tercapai: 30 yang rata, dan mulai berikutnya profil yang lebih ringan. */
  onOverload() {
    if (this.pacer.target === 60) this.halveRate();
    this.profiles.tooHeavy(CONFIG.graphics.name);
  }

  halveRate() { this.pacer.target = 30; this.quality.restart(2); }

  start() { this.audio.enable(); this.restart(); }

  /** Permainan baru yang bersih dari keadaan mana pun. */
  restart() {
    this.clear();
    if (!this.state.go('playing')) return false;
    this.audio.restart();
    return true;
  }

  clear() {
    for (const system of [this.boat, this.controller, this.camera, this.enemies, this.arsenal, this.weapon, this.flares, this.effects, this.armor, this.waves, this.score, this.warning, this.hud]) system.reset();
    this.post.motion.reset(); this.post.blur.strength = 0;
    this.reason = ''; this.record = false;
  }

  pause(reason = '') { if (this.paused) return false; this.reason = reason; return this.state.go('paused'); }
  resume() { return !this.lost && this.state.is('paused') && this.state.go(this.boat.alive ? 'playing' : 'dying'); }

  onState(name: StateName, from?: StateName) {
    this.input.clear();
    this.quality.settle();
    this.screens.show(name, this);
    this.settings.open(false);
    this.audio.setPaused(this.paused, name === 'paused' || from === 'paused');
    if (name === 'over') this.audio.ui?.play('over', 0.45);
  }

  onWave(number: number) {
    const { aircraft, tanks } = this.waves.rules;
    this.hud.announce(`Gelombang ${number}`, tanks ? `${aircraft} pesawat, ${tanks} tank` : `${aircraft} pesawat`);
    this.effects.signal('wave');
  }

  onWaveCleared(number: number) {
    const healed = this.armor.recover();
    this.score.add(100 * number);
    if (healed) { this.hud.heal = 1.6; this.effects.signal('heal'); }
    this.hud.announce('Gelombang selesai', healed ? `Armor +${healed}, skor +${100 * number}` : `Skor +${100 * number}`);
  }

  /** Skor akhir tidak berubah lagi setelah kapal hancur. */
  onKill(e: Enemy) { if (this.boat.alive) this.score.add(e.kind.score); }
  onDecoy() { if (this.boat.alive) this.score.add(25); }

  /** Satu-satunya jalan armor berkurang. */
  hurt(source: DamageSource, position: THREE.Vector3) {
    if (!this.boat.alive || !this.state.is('playing')) return;
    this.armor.damage(source);
    this.hud.hurt = Math.max(this.hud.hurt, { missile: 1, cliff: 0.9, bullet: 0.45 }[source]);
    this.camera.shake.hit({ missile: 0.85, cliff: 0.75, bullet: 0.22 }[source]);
    this.effects.signal('hurt', { source, position });
    if (this.armor.value > 0) return;
    this.boat.sink();
    this.record = this.score.finish();
    this.effects.signal('lost');
    this.state.go('dying');
  }

  /** Lepas kendali, beberapa ledakan, tenggelam, lalu layar game over. */
  die(dt: number) {
    const { boat, effects } = this, before = boat.ruin, at = (t: number) => before < t && boat.ruin + dt >= t;
    boat.founder(dt, this.time);
    if (at(0.02) || at(0.55)) effects.explosions.burst(effects.v2.copy(boat.position).setY(boat.position.y + 1), boat.velocity, 0.7);
    if (at(1.25)) { effects.explosions.burst(effects.v2.copy(boat.position).setY(boat.position.y + 1), boat.velocity, 1.25); effects.water.impact(boat.position, boat.velocity, 1.3); this.camera.shake.hit(1); }
    if (boat.ruin < 2.4) effects.explosions.burn(boat, dt);
    if (boat.ruin > 3.6) this.state.go('over');
  }

  step(dt: number) {
    const { boat, state } = this, playing = state.is('playing');
    this.time += dt;
    this.effects.time = this.time;
    boat.previous.z = boat.z; boat.previous.lat = boat.lat;
    if (state.is('dying')) this.die(dt);
    else if (this.controller.update(dt, this.time, playing ? this.input.read() : this.controller.autopilot()) && playing) {
      const side = Math.sign(boat.lat);
      this.effects.sparks(this.path.place(boat.z + 2, boat.lat + side * 2, 0.9, this.effects.v2), boat.velocity, 'spark', 26);
      this.hurt('cliff', this.effects.v2);
    }
    if (playing) this.waves.update(dt);
    this.enemies.update(dt, this.time, playing);
    // Kembali ke awal periode. Dunia di sana identik, jadi gambar tidak berubah dan koordinat tetap kecil.
    if (boat.z >= CONFIG.period) for (const system of [boat, this.enemies, this.arsenal, this.weapon, this.flares, this.effects, this.audio]) system.shift(-CONFIG.period);
    this.weapon.update(dt, playing);
    this.flares.update(dt);
    this.arsenal.update(dt);
    this.warning.update();
    this.camera.update(dt, this.time, boat);
    this.effects.update(dt, boat);
    this.world.update(this.time, boat, this.camera.view);
    this.lighting.update(boat, this.camera.view);
    this.post.update(dt, this.time, this.camera.view, boat.speed);
    this.audio.update(dt);
    this.hud.update(dt, this);
  }

  render() {
    this.lighting.updateReflection(this.boat);
    this.lighting.beforeRender();
    this.post.render(this.scene, this.camera.view);
  }

  loop() {
    let last = performance.now();
    this.renderer.setAnimationLoop(now => {
      if (!this.pacer.tick(now)) return;
      const elapsed = (now - last) / 1000, dt = clamp(elapsed, 0, 0.05); // jeda panjang tidak membuat lompatan
      last = now;
      if (this.paused || this.asleep || this.lost) return;
      this.step(dt);
      this.render();
      this.quality.update(elapsed, Math.max(this.pacer.interval, 1 / 60));
    });
  }
}
