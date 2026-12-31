import * as THREE from 'three';
import { CONFIG } from '../core/config';
import { clamp } from '../core/math';
import type { SoundName } from './sounds';
import { EnemyAudioController } from './EnemyAudioController';
import { EngineAudioController } from './EngineAudioController';
import { EnvironmentAudioController } from './EnvironmentAudioController';
import { ExplosionAudioController } from './ExplosionAudioController';
import { MusicController } from './MusicController';
import { SoundBank } from './SoundBank';
import { UIAudioController } from './UIAudioController';
import { WaterAudioController } from './WaterAudioController';
import { WeaponAudioController } from './WeaponAudioController';
import { ECHO } from './sounds';
import type { Game } from '../core/Game';

export type Sound = THREE.Audio | THREE.PositionalAudio;
export type VolumeName = 'master' | 'sfx' | 'ambient' | 'music';
export type BusName = 'sfx' | 'ambient' | 'music' | 'engine' | 'air' | 'score' | 'world' | 'ui';
export type SignalType = 'detect' | 'lock' | 'fire' | 'hit' | 'flare' | 'launch' | 'gun' | 'whiz' | 'hurt' | 'explode' | 'impact' | 'wave' | 'heal' | 'reload' | 'lost';

export interface PlayOptions {
  bus?: BusName; at?: THREE.Vector3 | null; follow?: THREE.Vector3 | null; volume?: number; rate?: number; priority?: number; delay?: number; cutoff?: number; loop?: boolean;
}

export type Voice = ({ audio: THREE.Audio; spatial: false } | { audio: THREE.PositionalAudio; spatial: true }) & {
  filter: BiquadFilterNode; ticket: number; priority: number; started: number; freeAt: number;
  follow: THREE.Vector3 | null; point: THREE.Vector3; bus: BusName;
};

export interface VoiceHandle { voice: Voice; ticket: number }

interface Controller { reset?(): void; update?(dt: number, game: Game): void }

export class AudioManager {
  game: Game;

  loading: Promise<boolean>;
  ducks: GainNode[];
  controllers: Controller[];

  ready: boolean;
  muted: boolean;
  paused: boolean;
  asleep = false;
  volumes: { master: number; sfx: number; ambient: number; music: number; };
  bank: SoundBank;
  listener: THREE.AudioListener;
  bus: Record<BusName, GainNode>;
  loops: Sound[];
  voices: Voice[];
  last: Record<string, number>;
  engine: EngineAudioController;
  weapon: WeaponAudioController;
  explosion: ExplosionAudioController;
  water: WaterAudioController;
  environment: EnvironmentAudioController;
  enemy: EnemyAudioController;
  music: MusicController;
  ui: UIAudioController;
  frozen: Sound[] | null;
  freezing: ReturnType<typeof setTimeout>;

  static KEY = 'nebula-rift-audio';
  static POSITIONAL = 22;
  static FLAT = 12;

  constructor(game: Game) {
    this.game = game;
    this.ready = false; this.muted = false; this.paused = false;
    this.volumes = { master: 0.9, sfx: 0.9, ambient: 0.75, music: 0.7 };
    this.restoreVolumes();
    this.bank = new SoundBank(CONFIG.seed + 90);
    this.loading = this.bank.bake().then(() => true, error => { console.warn('Audio tidak tersedia:', error); return false; });
  }

  /** Hanya angka 0..1 yang diterima; catatan rusak memakai nilai bawaan. */
  restoreVolumes() {
    try {
      const saved = JSON.parse(this.game.platform.read(AudioManager.KEY) ?? '{}');
      for (const name of Object.keys(this.volumes) as VolumeName[]) if (Number.isFinite(saved?.[name])) this.volumes[name] = clamp(saved[name], 0, 1);
    } catch { /* pakai nilai bawaan */ }
  }

  /** Harus dipanggil dari klik atau tombol: browser hanya mengizinkan AudioContext menyala dari interaksi. */
  async enable() {
    if (this.ready) return true;
    this.listener ??= new THREE.AudioListener();
    const { context } = this.listener;
    await context.resume();
    if (!await this.loading) return false;
    const echo = await this.bank.render(2.6, 'impulse', ECHO, context.sampleRate); // ConvolverNode menuntut sample rate perangkat
    if (this.ready) return true; // klik ganda selama menunggu
    try { this.build(echo); } catch (error) { console.warn('Audio gagal disiapkan:', error); return false; }
    this.ready = true;
    this.setMaster();
    if (this.asleep) context.suspend();
    if (this.game.paused) this.setPaused(true);
    return true;
  }

  /** Aplikasi ke latar belakang: AudioContext benar-benar berhenti, tidak hanya senyap. */
  sleep() { this.asleep = true; if (this.ready) this.listener.context.suspend(); }
  wake() { this.asleep = false; if (this.ready) this.listener.context.resume(); }

  build(impulse: AudioBuffer) {
    const { context } = this.listener, node = (to: AudioNode) => { const g = context.createGain(); g.connect(to); return g; };
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -9; limiter.ratio.value = 10; limiter.knee.value = 8; limiter.attack.value = 0.003; limiter.release.value = 0.22;
    limiter.connect(this.listener.getInput());
    const sfx = node(limiter), ambient = node(limiter), music = node(limiter);
    // Ducking: mesin dan lingkungan memberi ruang sesaat untuk ledakan dan tembakan.
    this.ducks = [node(sfx), node(ambient), node(music)];
    this.bus = { sfx, ambient, music, engine: node(this.ducks[0]), air: node(this.ducks[1]), score: node(this.ducks[2]), world: node(sfx), ui: node(sfx) };
    const echo = context.createConvolver(), wet = node(sfx);
    echo.buffer = impulse; wet.gain.value = 0.12;
    this.bus.world.connect(echo).connect(wet);
    this.applyVolumes();

    this.loops = [];
    this.voices = Array.from({ length: AudioManager.POSITIONAL + AudioManager.FLAT }, (_, i) => {
      const filter = context.createBiquadFilter(), state = { filter, ticket: 0, priority: 0, started: 0, freeAt: 0, follow: null, point: new THREE.Vector3(), bus: 'world' as BusName };
      filter.type = 'lowpass';
      if (i >= AudioManager.POSITIONAL) { const audio = new THREE.Audio(this.listener); audio.setFilter(filter); return { ...state, audio, spatial: false }; }
      const audio = this.panned();
      audio.setFilter(filter);
      audio.setDistanceModel('inverse'); audio.setRefDistance(28); audio.setRolloffFactor(1.1);
      return { ...state, audio, spatial: true };
    });
    this.last = {};
    this.engine = new EngineAudioController(this);
    this.weapon = new WeaponAudioController(this);
    this.explosion = new ExplosionAudioController(this);
    this.water = new WaterAudioController(this);
    this.environment = new EnvironmentAudioController(this);
    this.enemy = new EnemyAudioController(this);
    this.music = new MusicController(this);
    this.ui = new UIAudioController(this);
    this.controllers = [this.engine, this.weapon, this.water, this.environment, this.enemy, this.music]; // yang punya keadaan per frame atau per permainan
  }

  get now() { return this.listener.context.currentTime; }

  route(audio: Sound, bus: BusName) { audio.gain.disconnect(); audio.gain.connect(this.bus[bus]); }

  panned() {
    const audio = new THREE.PositionalAudio(this.listener);
    audio.panner.panningModel = 'equalpower'; // kiri-kanan tegas di speaker, dan jauh lebih ringan daripada HRTF
    return audio;
  }

  /** Suara menerus: dibuat sekali, lalu hanya volume dan pitch-nya yang diubah. */
  loop(name: SoundName, bus: BusName, offset?: number) { return this.sustain(new THREE.Audio(this.listener), name, bus, offset); }
  surround(name: SoundName, bus: BusName) { return this.sustain(this.panned(), name, bus); }

  private sustain<T extends Sound>(audio: T, name: SoundName, bus: BusName, offset?: number): T {
    const buffer = this.bank.buffers[name][0];
    audio.setBuffer(buffer);
    audio.setLoop(true);
    audio.gain.gain.value = 0;
    audio.userData.point = new THREE.Vector3(); // posisi dunia, diisi pengendalinya
    this.route(audio, bus);
    audio.offset = offset ?? Math.random() * buffer.duration; // dua loop dari buffer yang sama tidak pernah sefase
    audio.play();
    this.loops.push(audio);
    return audio;
  }

  /** Voice kosong; bila habis, ambil dari suara yang prioritasnya lebih rendah. */
  take(spatial: boolean, priority: number) {
    let best: Voice | null = null;
    for (const v of this.voices) {
      if (v.spatial !== spatial) continue;
      if (!v.audio.isPlaying && v.freeAt <= this.now) return v;
      if (v.priority < priority && (!best || v.priority < best.priority || (v.priority === best.priority && v.started < best.started))) best = v;
    }
    if (best?.audio.isPlaying) best.audio.stop();
    return best;
  }

  /** at = Vector3 diam; follow = Vector3 yang terus diikuti. Mengembalikan pegangan untuk release()/tune(), atau null. */
  play(name: SoundName, { bus = 'world', at = null, follow = null, volume = 1, rate = 1, priority = 1, delay = 0, cutoff = 20000, loop = false }: PlayOptions = {} as PlayOptions) {
    if (!this.ready || this.paused && bus !== 'ui') return null;
    const v = this.take(!!(at || follow), priority);
    if (!v) return null;
    const { audio, filter } = v, takes = this.bank.buffers[name];
    this.last[name] = ((this.last[name] ?? -1) + 1 + Math.floor(Math.random() * Math.max(1, takes.length - 1))) % takes.length; // tidak pernah variasi yang sama dua kali berturut-turut
    audio.stop(); // buang posisi putar lama, termasuk milik suara yang dibekukan saat jeda
    if (this.frozen) this.frozen = this.frozen.filter(a => a !== audio);
    audio.setBuffer(takes[this.last[name]]);
    audio.setLoop(loop);
    this.route(audio, bus);
    filter.frequency.value = cutoff;
    audio.gain.gain.cancelScheduledValues(0);
    audio.gain.gain.setValueAtTime(volume, this.now);
    audio.setPlaybackRate(rate);
    audio.play(delay);
    Object.assign(v, { bus, priority, started: this.now, follow, freeAt: 0 });
    if (v.spatial) { this.game.camera.view.updateMatrixWorld(); this.place(v.audio, v.point.copy((at || follow)!)); }
    return { voice: v, ticket: ++v.ticket };
  }

  /**
   * Pendengar diam di titik nol dan sumber ditempatkan relatif terhadap kamera. Dengan begitu kembalinya dunia
   * ke awal periode (lompatan 5 km) tidak pernah masuk ke panner, yang akan menghaluskannya menjadi lintasan palsu.
   */
  place(audio: THREE.PositionalAudio, world: THREE.Vector3) { audio.position.copy(world).applyMatrix4(this.game.camera.view.matrixWorldInverse); audio.position.x *= 2; audio.updateMatrixWorld(); } // x digandakan: ngarai sempit, tetapi kiri dan kanan harus jelas

  owns(handle: VoiceHandle | null) { return !!handle && handle.voice.ticket === handle.ticket && handle.voice.audio.isPlaying; }

  /** Hentikan dengan pudar singkat supaya tidak terdengar klik. */
  release(handle: VoiceHandle | null, fade: number = 0.04) {
    if (!handle || !this.owns(handle)) return;
    const { audio } = handle.voice;
    audio.gain.gain.setTargetAtTime(0, this.now, fade);
    audio.stop(fade * 5);
    handle.voice.freeAt = this.now + fade * 5;
    handle.voice.follow = null;
  }

  duck(depth: number, hold: number = 0.12) {
    for (const [i, { gain }] of this.ducks.entries()) {
      gain.cancelScheduledValues(this.now);
      gain.setTargetAtTime(1 - (i === 2 ? Math.min(0.8, depth * 1.3) : depth), this.now, 0.02); // musik mengalah paling jauh
      gain.setTargetAtTime(1, this.now + hold, 0.35);
    }
  }

  setVolume(name: VolumeName, value: number) {
    this.volumes[name] = value;
    this.game.platform.write(AudioManager.KEY, JSON.stringify(this.volumes));
    if (this.ready) { this.applyVolumes(); this.setMaster(); }
  }

  applyVolumes() { for (const name of ['sfx', 'ambient', 'music'] as const) this.bus[name].gain.setTargetAtTime(this.volumes[name] ** 2, this.now, 0.03); } // kuadrat: terasa rata di telinga
  setMaster() { this.listener.setMasterVolume(this.muted ? 0 : this.volumes.master ** 2); }
  setMuted(muted: boolean) { this.muted = muted; if (this.ready) this.setMaster(); }

  /** Dunia memudar lalu benar-benar dijeda, dan lanjut dari titik yang sama. Suara antarmuka tetap hidup. */
  setPaused(paused: boolean, chime: boolean = true) {
    if (!this.ready || paused === this.paused) return;
    if (chime) this.ui.pause(paused);
    this.paused = paused;
    for (const name of ['engine', 'air', 'world', 'score'] as const) this.bus[name].gain.setTargetAtTime(paused ? 0 : 1, this.now, 0.04);
    clearTimeout(this.freezing);
    if (paused) this.freezing = setTimeout(() => {
      this.frozen = [...this.loops, ...this.voices.filter(v => v.bus !== 'ui').map(v => v.audio)].filter(a => a.isPlaying);
      for (const a of this.frozen) a.pause();
    }, 250);
    else { for (const a of this.frozen ?? []) if (!a.isPlaying) a.play(); this.frozen = null; }
  }

  /** Kejadian dari gameplay, dikirim pada frame yang sama dengan partikelnya. */
  signal(type: SignalType, data?: any) {
    if (!this.ready) return;
    const { weapon, enemy, ui } = this;
    switch (type) {
      case 'detect': case 'lock': case 'fire': case 'hit': case 'flare': weapon[type](data); break;
      case 'launch': case 'gun': case 'whiz': case 'hurt': enemy[type](data); break;
      case 'explode': this.explosion.burst(data); break;
      case 'impact': this.water.impact(data); break;
      case 'wave': case 'heal': ui.play(type, 0.3); break;
      case 'reload': ui.play('ready', 0.14); break;
      case 'lost': this.duck(0.7, 1.5); break;
    }
  }

  /** Dunia kembali ke awal periode: sumber diam ikut digeser. */
  shift(dz: number) { if (this.ready) for (const v of this.voices) v.point.z += dz; }

  restart() {
    if (!this.ready) return;
    this.frozen = this.frozen?.filter(a => this.loops.includes(a)) ?? null;
    for (const v of this.voices) this.release({ voice: v, ticket: v.ticket });
    for (const c of this.controllers) c.reset?.();
    this.ui.play('restart', 0.4);
  }

  update(dt: number) {
    if (!this.ready || this.paused || dt <= 0) return;
    this.game.camera.view.updateMatrixWorld(); this.game.boat.group.updateMatrixWorld(); // posisi frame ini, bukan frame lalu
    this.listener.updateMatrixWorld();
    for (const c of this.controllers) c.update?.(dt, this.game);
    for (const v of this.voices) if (v.spatial && v.audio.isPlaying) this.place(v.audio, v.follow ? v.point.copy(v.follow) : v.point);
    for (const a of this.loops) if (a instanceof THREE.PositionalAudio) this.place(a, a.userData.point);
  }

  dispose() {
    if (!this.ready) return;
    this.ready = false;
    clearTimeout(this.freezing);
    for (const a of [...this.loops, ...this.voices.map(v => v.audio)]) { if (a.isPlaying) a.stop(); a.gain.disconnect(); }
    this.listener.context.close();
  }
}
