import { seededRandom } from '../core/math';
import { SoundKit } from './SoundKit';
import { SOUNDS } from './sounds';
import type { LoopKind, Recipe } from './sounds';

/** Merender resep menjadi AudioBuffer. Tidak membutuhkan interaksi pemain, jadi dikerjakan saat halaman memuat. */
export class SoundBank {
  buffers: Record<string, AudioBuffer[]>;
  random: () => number;
  noise: AudioBuffer;

  static RATE = 44100;

  constructor(seed: number) { this.buffers = {}; this.random = seededRandom(seed); }

  async bake() {
    const { RATE } = SoundBank, noise = this.noise = new AudioBuffer({ length: RATE * 5, sampleRate: RATE, numberOfChannels: 1 }), data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = this.random() * 2 - 1;
    for (const [name, [seconds, variants, loop, recipe]] of Object.entries(SOUNDS)) {
      this.buffers[name] = [];
      for (let i = 0; i < variants; i++) this.buffers[name].push(await this.render(seconds, loop, recipe));
    }
  }

  async render(seconds: number, loop: LoopKind, recipe: Recipe, RATE: number = SoundBank.RATE) {
    const looping = loop === 'tone' || loop === 'noise', channels = loop === 'impulse' ? 2 : 1;
    const lead = looping ? 1 : 0, fade = looping ? Math.round(0.4 * RATE) : 0, length = Math.round(seconds * RATE); // lead: filter sudah stabil
    const out = new AudioBuffer({ length, sampleRate: RATE, numberOfChannels: channels });
    for (let c = 0; c < channels; c++) { // kanal gema dirender dengan noise berbeda, jadi terdengar lebar
      const context = new OfflineAudioContext(1, length + lead * RATE + fade, RATE);
      recipe(new SoundKit(context, this.random, this.noise));
      const from = (await context.startRendering()).getChannelData(0).subarray(lead * RATE), to = out.getChannelData(c);
      to.set(from.subarray(0, length));
      // Awal loop dilebur dengan kelanjutan akhirnya: ujung dan pangkal menjadi satu gelombang.
      for (let i = 0; i < fade; i++) { const t = i / fade, a = loop === 'tone' ? t : Math.sin(t * Math.PI / 2), b = loop === 'tone' ? 1 - t : Math.cos(t * Math.PI / 2); to[i] = from[i] * a + from[length + i] * b; }
      let peak = 1e-6, power = 0;
      for (const v of to) { peak = Math.max(peak, Math.abs(v)); power += v * v; }
      const level = Math.min(0.9 / peak, looping ? 0.2 / Math.sqrt(power / length) : Infinity); // loop disamakan kerasnya, suara sekali main disamakan puncaknya
      for (let i = 0; i < length; i++) to[i] *= level;
      if (!looping) for (let i = 0; i < 256; i++) to[length - 1 - i] *= i / 256;
    }
    return out;
  }
}
