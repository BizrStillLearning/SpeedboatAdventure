/*
 * AUDIO: semua suara disintesis satu kali saat memuat, lalu diputar dari cache.
 * sumber -> filter suara -> (panner) -> bus -> ducking -> SFX / lingkungan -> limiter -> listener (master)
 */
/** Angka tetap, atau titik [detik, nilai]. */
export type Curve = number | number[][];

/** Alat sintesis kecil di atas OfflineAudioContext. Nilai boleh angka, atau titik [[detik, nilai], ...] yang dihubungkan eksponensial. */
export class SoundKit {
  context: OfflineAudioContext;
  random: () => number;
  white: AudioBuffer;
  out: AudioDestinationNode;

  constructor(context: OfflineAudioContext, random: () => number, noise: AudioBuffer) { this.context = context; this.random = random; this.white = noise; this.out = context.destination; }

  range(a: number, b: number) { return a + this.random() * (b - a); }

  set(param: AudioParam, value: Curve) {
    if (typeof value === 'number') { param.value = value; return; }
    const safe = (v: number) => Math.max(v, 1e-4);
    param.value = safe(value[0][1]); // berlaku juga sebelum titik pertama
    param.setValueAtTime(safe(value[0][1]), value[0][0]);
    for (const [t, v] of value.slice(1)) param.exponentialRampToValueAtTime(safe(v), t);
  }

  gain(value: Curve, to: AudioNode | AudioParam = this.out) { const g = this.context.createGain(); this.set(g.gain, value); if (to instanceof AudioParam) g.connect(to); else g.connect(to); return g; }
  /** Amplop pukulan: naik cepat, lalu meluruh. */
  hit(peak: number, attack: number, decay: number, to: AudioNode = this.out, at: number = 0) { return this.gain([[at, 0], [at + attack, peak], [at + attack + decay, 0]], to); }

  filter(type: BiquadFilterType, frequency: Curve, q: number, to: AudioNode = this.out) {
    const f = this.context.createBiquadFilter();
    f.type = type; f.Q.value = q; this.set(f.frequency, frequency); f.connect(to);
    return f;
  }

  drive(amount: number, to: AudioNode = this.out) {
    const s = this.context.createWaveShaper();
    s.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * amount) / Math.tanh(amount));
    s.connect(to);
    return s;
  }

  tone(type: OscillatorType, frequency: Curve, to: AudioNode, at: number = 0) {
    const o = this.context.createOscillator();
    o.type = type; this.set(o.frequency, frequency); o.connect(to); o.start(at);
    return o;
  }

  noise(to: AudioNode, rate: number = 1) {
    const s = this.context.createBufferSource();
    s.buffer = this.white; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, this.random() * 4);
    return s;
  }

  /** Getaran lambat pada parameter apa pun. */
  wobble(param: AudioParam, frequency: number, depth: number) { this.tone('sine', frequency, this.gain(depth, param)); }
}
