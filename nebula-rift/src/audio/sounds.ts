import type { SoundKit } from './SoundKit';

/** Tangga nada musik: D minor, empat bar, 16 langkah per bar, 0,125 detik per langkah. */
export const MUSIC = {
  root: (bar: number) => 36.708 * 2 ** ([0, 0, 8, 10][bar] / 12),
  /** Panggil write(langkah, bar, detik) untuk satu putaran penuh ditambah sisa yang dilebur di sambungan. */
  steps(k: SoundKit, write: (step: number, bar: number, at: number) => void) { for (let i = 0; i * 0.125 < 9.4; i++) write(i % 16, Math.floor(i / 16) % 4, i * 0.125); },
};

/** Resep suara: [detik, jumlah variasi, jenis loop, resep]. Frekuensi pada loop bernada adalah kelipatan 1/detik, jadi sambungannya utuh. */
type Sound = readonly [seconds: number, variants: number, loop: LoopKind, recipe: Recipe];

const table = {
  // Mesin: lima lapis yang dicampur langsung menurut kecepatan.
  core: [2, 1, 'tone', (k: SoundKit) => {
    const body = k.drive(2.2, k.filter('lowpass', 420, 0.8)), beat = k.gain(0.75, body);
    k.wobble(beat.gain, 8, 0.2);
    k.tone('sawtooth', 55, k.gain(0.5, beat)); k.tone('sawtooth', 55.5, k.gain(0.5, beat)); k.tone('sawtooth', 82.5, k.gain(0.3, beat)); k.tone('square', 27.5, k.gain(0.45, beat));
  }],
  turbine: [2, 1, 'tone', (k: SoundKit) => {
    const band = k.filter('bandpass', 1100, 0.9), carrier = k.tone('sine', 220, k.gain(0.8));
    k.wobble(carrier.frequency, 330, 260); k.wobble(carrier.frequency, 6, 5);
    k.tone('sawtooth', 440, k.gain(0.35, band)); k.tone('sawtooth', 443, k.gain(0.35, band)); k.tone('triangle', 660, k.gain(0.25));
  }],
  whine: [2, 1, 'tone', (k: SoundKit) => {
    for (const [f, g] of [[1240, 0.6], [1860.5, 0.35], [2480, 0.12]]) k.wobble(k.tone('sine', f, k.gain(g)).frequency, 5, f * 0.004);
  }],
  roar: [3, 1, 'noise', (k: SoundKit) => {
    const flutter = k.gain(0.7, k.drive(1.8, k.filter('lowpass', 1500, 0.4)));
    k.wobble(flutter.gain, 23, 0.22); k.wobble(flutter.gain, 9, 0.12);
    k.noise(k.filter('bandpass', 240, 0.6, k.gain(1.6, flutter))); k.noise(k.filter('bandpass', 900, 0.7, k.gain(0.5, flutter)));
  }],
  boost: [1.7, 1, null, (k: SoundKit) => {
    k.noise(k.filter('bandpass', [[0, 250], [0.35, 3200], [1.6, 500]], 0.9, k.hit(0.9, 0.22, 1.35)));
    k.tone('sawtooth', [[0, 70], [0.4, 240], [1.6, 150]], k.filter('lowpass', [[0, 300], [0.35, 2400], [1.6, 300]], 2, k.hit(0.35, 0.18, 1.3)));
    k.tone('sine', [[0, 95], [0.5, 34]], k.hit(0.8, 0.015, 0.6));
  }],
  vent: [0.9, 2, null, (k: SoundKit) => {
    k.noise(k.filter('bandpass', [[0, k.range(4600, 5600)], [0.8, 900]], 0.8, k.hit(0.7, 0.03, 0.8)));
    k.tone('sine', [[0, 880], [0.85, 260]], k.hit(0.14, 0.04, 0.75));
  }],
  // Senjata
  charge: [1.15, 1, null, (k: SoundKit) => {
    const out = k.gain([[0, 0.02], [0.95, 0.8], [1.08, 0.9], [1.15, 0]]), pulse = k.gain(0.7, out), lfo = k.tone('sine', [[0, 6], [1.1, 34]], k.gain(0.3, pulse.gain));
    k.tone('sine', [[0, 170], [1.1, 1360]], pulse); k.tone('sawtooth', [[0, 85], [1.1, 680]], k.filter('lowpass', [[0, 260], [1.1, 3200]], 3, k.gain(0.3, pulse)));
  }],
  ready: [0.26, 1, null, (k: SoundKit) => { k.tone('sine', 1320, k.hit(0.6, 0.004, 0.09)); k.tone('sine', 1980, k.hit(0.6, 0.004, 0.14, k.out, 0.08)); }],
  fire: [0.8, 3, null, (k: SoundKit) => {
    const top = k.range(1900, 2500), body = k.drive(2.5, k.hit(0.7, 0.003, 0.42));
    k.tone('sawtooth', [[0, top], [0.09, top * 0.3], [0.4, 110]], k.gain(0.5, body)); k.tone('sine', [[0, top * 1.5], [0.16, 260]], k.gain(0.6, body));
    k.noise(k.filter('bandpass', [[0, 5200], [0.3, 700]], 0.8, k.hit(0.7, 0.002, 0.3)));
    k.tone('sine', [[0, 165], [0.22, 42]], k.hit(1, 0.003, 0.32));
  }],
  missile: [1, 1, 'noise', (k: SoundKit) => {
    const buzz = k.gain(0.7, k.filter('lowpass', 3600, 0.5));
    k.wobble(buzz.gain, 31, 0.28);
    k.noise(k.filter('bandpass', 1300, 1.1, k.gain(1.2, buzz))); k.tone('sawtooth', 310, k.gain(0.2, buzz)); k.tone('sawtooth', 623, k.gain(0.14, buzz));
  }],
  hit: [0.45, 2, null, (k: SoundKit) => {
    const base = k.range(480, 620);
    for (const [ratio, g] of [[1, 0.5], [1.48, 0.4], [2.13, 0.3], [3.42, 0.22], [5.1, 0.12]]) k.tone('sine', base * ratio, k.hit(g, 0.001, 0.4 / Math.sqrt(ratio)));
    k.noise(k.filter('highpass', 2600, 0.7, k.hit(0.8, 0.001, 0.05)));
  }],
  // Ledakan: tiga lapis yang diputar terpisah
  blast: [1.5, 3, null, (k: SoundKit) => {
    const crush = k.drive(3.2, k.hit(0.8, 0.003, 1.25));
    k.noise(k.filter('lowpass', [[0, k.range(6500, 8500)], [0.12, 1500], [1.2, 160]], 0.8, crush));
    k.tone('sine', [[0, k.range(125, 150)], [0.35, 38], [1.2, 27]], k.hit(1, 0.004, 1));
    k.noise(k.filter('highpass', 3200, 0.7, k.hit(0.7, 0.001, 0.035)));
    k.tone('sawtooth', [[0, k.range(700, 1000)], [0.25, 60]], k.hit(0.25, 0.002, 0.24, crush)); // sengatan energi khas fiksi ilmiah
  }],
  debris: [2, 2, null, (k: SoundKit) => {
    for (let i = 0; i < 30; i++) {
      const at = k.range(0.02, 1) ** 1.6 * 1.7, level = k.range(0.15, 0.7) * (1 - at / 2.1), f = k.range(700, 5200);
      if (i % 4) k.noise(k.filter('bandpass', f, 3, k.hit(level, 0.002, k.range(0.02, 0.09), k.out, at)));
      else for (const ratio of [1, 2.76]) k.tone('sine', f * 0.6 * ratio, k.hit(level * 0.3, 0.001, k.range(0.08, 0.25), k.out, at));
    }
  }],
  rumble: [3.6, 2, null, (k: SoundKit) => {
    const out = k.gain([[0, 0.02], [0.12, 0.9], [1.2, 0.45], [3.5, 0]]), shake = k.gain(0.7, out);
    k.wobble(shake.gain, k.range(5, 8), 0.25); k.wobble(shake.gain, k.range(2, 3), 0.2);
    k.noise(k.filter('lowpass', [[0, 170], [3.4, 55]], 0.7, k.gain(2.4, shake)), 0.5); k.tone('sine', [[0, 50], [3.4, 25]], k.gain(0.7, shake));
  }],
  // Air
  rush: [4, 1, 'noise', (k: SoundKit) => {
    const low = k.gain(0.8), high = k.gain(0.3);
    k.wobble(low.gain, 0.75, 0.15); k.wobble(high.gain, 1.75, 0.12);
    k.noise(k.filter('bandpass', 700, 0.4, low)); k.noise(k.filter('highpass', 3400, 0.5, high));
  }],
  river: [6, 1, 'noise', (k: SoundKit) => {
    for (const [f, q, g, w] of [[420, 0.8, 0.8, 1 / 3], [1150, 1.4, 0.45, 5 / 6], [2600, 1.2, 0.16, 4 / 3]]) { const a = k.gain(g); k.wobble(a.gain, w, g * 0.35); k.noise(k.filter('bandpass', f, q, a)); }
    for (let i = 0; i < 34; i++) { const at = k.range(1.1, 6.2), f = k.range(320, 980); k.tone('sine', [[at, f], [at + 0.07, f * 1.7]], k.hit(k.range(0.04, 0.13), 0.01, 0.07, k.out, at)); } // gelembung
  }],
  slap: [0.55, 3, null, (k: SoundKit) => {
    k.noise(k.filter('lowpass', [[0, k.range(1500, 2600)], [0.4, 260]], 0.8, k.hit(0.9, 0.006, 0.4)));
    k.tone('sine', [[0, k.range(95, 130)], [0.16, 52]], k.hit(0.6, 0.004, 0.2));
  }],
  splash: [2.3, 3, null, (k: SoundKit) => {
    k.noise(k.filter('lowpass', [[0, 3800], [0.25, 1100], [1.6, 320]], 0.6, k.hit(1, 0.012, 1.3)));
    k.noise(k.filter('highpass', 2800, 0.5, k.gain([[0, 0.02], [0.18, 0.4], [2.2, 0]])));
    k.tone('sine', [[0, k.range(85, 105)], [0.5, 34]], k.hit(1, 0.006, 0.6));
    for (let i = 0; i < 22; i++) { const at = k.range(0.35, 1.9), f = k.range(700, 2300); k.tone('sine', [[at, f], [at + 0.05, f * 1.5]], k.hit(k.range(0.03, 0.12), 0.004, 0.05, k.out, at)); } // tetesan jatuh
  }],
  // Lingkungan
  canyon: [8, 1, 'noise', (k: SoundKit) => {
    const bed = k.gain(1);
    k.wobble(bed.gain, 0.125, 0.3);
    k.noise(k.filter('lowpass', 210, 0.6, bed), 0.6);
    for (const [f, w, g] of [[262, 0.25, 0.9], [393, 0.375, 0.5], [588, 0.5, 0.25]]) { const a = k.gain(g); k.wobble(a.gain, w, g * 0.6); k.noise(k.filter('bandpass', f, 28, a)); } // dinding ngarai beresonansi
  }],
  wind: [5, 1, 'noise', (k: SoundKit) => {
    const body = k.gain(0.9), howl = k.gain(0.5), band = k.filter('bandpass', 1050, 5, howl);
    k.wobble(body.gain, 0.6, 0.25); k.wobble(howl.gain, 0.4, 0.3); k.wobble(band.frequency, 0.2, 280);
    k.noise(k.filter('bandpass', 380, 0.5, body)); k.noise(band);
  }],
  // Musuh dan ancaman
  jet: [2, 1, 'tone', (k: SoundKit) => {
    const band = k.filter('bandpass', 620, 0.8);
    k.tone('sawtooth', 146, k.gain(0.5, band)); k.tone('sawtooth', 147.5, k.gain(0.5, band)); k.tone('square', 73, k.gain(0.3, band)); k.wobble(k.tone('sine', 910, k.gain(0.2)).frequency, 7, 14);
  }],
  gun: [0.2, 3, null, (k: SoundKit) => {
    k.noise(k.filter('bandpass', [[0, k.range(2600, 3400)], [0.12, 500]], 0.7, k.drive(2.5, k.hit(0.9, 0.001, 0.12))));
    k.tone('square', [[0, k.range(300, 380)], [0.09, 70]], k.hit(0.5, 0.001, 0.1));
  }],
  launch: [1.4, 2, null, (k: SoundKit) => {
    k.noise(k.filter('bandpass', [[0, 400], [0.2, 2400], [1.3, 500]], 0.7, k.hit(1, 0.05, 1.2)));
    k.tone('sawtooth', [[0, 90], [0.3, 190], [1.2, 60]], k.filter('lowpass', 900, 1, k.hit(0.5, 0.02, 0.9)));
  }],
  whiz: [0.32, 3, null, (k: SoundKit) => { const f = k.range(2600, 3800); k.noise(k.filter('bandpass', [[0, f], [0.3, f * 0.35]], 5, k.hit(1, 0.05, 0.24))); }],
  alarm: [0.1, 1, null, (k: SoundKit) => { k.tone('square', 1480, k.filter('lowpass', 3400, 1, k.hit(0.5, 0.003, 0.075))); k.tone('sine', 1980, k.hit(0.35, 0.003, 0.075)); }],
  armor: [0.8, 2, null, (k: SoundKit) => {
    const base = k.range(150, 190);
    for (const [ratio, g] of [[1, 0.5], [2.32, 0.4], [3.9, 0.3], [6.1, 0.18]]) k.tone('triangle', base * ratio, k.hit(g, 0.001, 0.7 / Math.sqrt(ratio)));
    k.noise(k.filter('lowpass', 2400, 0.7, k.drive(3, k.hit(0.9, 0.001, 0.14)))); k.tone('sine', [[0, 110], [0.3, 36]], k.hit(1, 0.003, 0.4));
  }],
  scrape: [1, 2, null, (k: SoundKit) => {
    const grit = k.gain(0.7, k.hit(1, 0.01, 0.95));
    k.wobble(grit.gain, k.range(24, 34), 0.3);
    k.noise(k.filter('bandpass', [[0, 2600], [0.9, 700]], 1.2, grit)); k.noise(k.filter('lowpass', 300, 0.8, k.hit(1, 0.002, 0.4)));
  }],
  flare: [1.3, 2, null, (k: SoundKit) => {
    k.tone('sine', [[0, 240], [0.09, 60]], k.hit(0.9, 0.002, 0.14));
    k.noise(k.filter('highpass', [[0, 1400], [1.2, 4200]], 0.6, k.hit(0.7, 0.01, 1.2)));
  }],
  heal: [0.9, 1, null, (k: SoundKit) => { [523, 659, 784, 1047].forEach((f, i) => k.tone('sine', f, k.hit(0.45, 0.01, 0.35, k.out, i * 0.08))); }],
  wave: [1.8, 1, null, (k: SoundKit) => {
    const horn = k.filter('lowpass', [[0, 300], [0.4, 1500], [1.6, 260]], 1.5, k.hit(0.7, 0.12, 1.6));
    for (const f of [73.4, 110, 146.8, 147.6]) k.tone('sawtooth', f, k.gain(0.35, horn));
  }],
  over: [2.8, 1, null, (k: SoundKit) => {
    const low = k.filter('lowpass', [[0, 1600], [2.6, 160]], 1, k.hit(0.8, 0.02, 2.7));
    for (const f of [220, 261.6, 329.6]) k.tone('sawtooth', [[0, f], [2.4, f / 2]], k.gain(0.3, low));
    k.tone('sine', [[0, 80], [2, 28]], k.hit(0.9, 0.01, 2.2));
  }],
  // Musik: empat lapis 120 BPM sepanjang empat bar, diputar serempak dan dicampur menurut ketegangan.
  drums: [8, 1, 'tone', (k: SoundKit) => MUSIC.steps(k, (step, bar, at) => {
    const kick = [0, 6, 8, 11].includes(step) || (bar === 3 && step === 14);
    if (kick) k.tone('sine', [[at, 130], [at + 0.12, 42]], k.hit(1, 0.002, 0.22, k.out, at)).stop(at + 0.3);
    if (step === 4 || step === 12) { k.noise(k.filter('bandpass', 1700, 0.6, k.hit(0.75, 0.002, 0.16, k.out, at))); k.tone('triangle', [[at, 210], [at + 0.1, 120]], k.hit(0.5, 0.002, 0.12, k.out, at)).stop(at + 0.2); }
    if (step % 2 === 0) k.noise(k.filter('highpass', 7500, 0.7, k.hit(step % 4 ? 0.22 : 0.12, 0.001, 0.035, k.out, at)));
    if (bar % 2 && step >= 12) k.tone('sine', [[at, 190 - step * 6], [at + 0.14, 70]], k.hit(0.6, 0.002, 0.16, k.out, at)).stop(at + 0.25); // tom
  })],
  bass: [8, 1, 'tone', (k: SoundKit) => {
    const out = k.drive(1.8, k.gain(0.7));
    MUSIC.steps(k, (step, bar, at) => {
      if (![0, 2, 3, 5, 6, 8, 10, 11, 13, 14].includes(step)) return;
      const f = MUSIC.root(bar) * (step === 13 ? 2 : 1), accent = step % 8 ? 1 : 1.5;
      k.tone('sawtooth', f * 2, k.filter('lowpass', [[at, 900 * accent], [at + 0.11, 170]], 5, k.hit(0.5, 0.004, 0.12, out, at))).stop(at + 0.2);
      k.tone('sine', f, k.hit(0.6, 0.004, 0.13, out, at)).stop(at + 0.2);
    });
  }],
  pad: [8, 1, 'tone', (k: SoundKit) => MUSIC.steps(k, (step, bar, at) => {
    if (step) return;
    const air = k.filter('lowpass', [[at, 420], [at + 1, 1100], [at + 2, 420]], 0.8, k.gain([[at, 0.05], [at + 0.35, 0.5], [at + 1.8, 0.4], [at + 2.4, 0]]));
    for (const semitone of [12, 19, 24, 27]) for (const detune of [0.997, 1.003]) k.tone('sawtooth', MUSIC.root(bar) * 2 ** (semitone / 12) * detune, k.gain(0.16, air), at).stop(at + 2.4);
  })],
  tension: [8, 1, 'tone', (k: SoundKit) => MUSIC.steps(k, (step, bar, at) => {
    const note = [0, 12, 7, 12, 3, 12, 7, 15][step % 8];
    k.tone('square', MUSIC.root(bar) * 8 * 2 ** (note / 12), k.filter('bandpass', step < 8 ? 1400 : 2200, 1.4, k.hit(0.5, 0.003, 0.09, k.out, at)), at).stop(at + 0.14);
  })],
  // Antarmuka
  click: [0.12, 1, null, (k: SoundKit) => { k.tone('triangle', [[0, 1500], [0.05, 700]], k.hit(0.7, 0.002, 0.07)); k.noise(k.filter('highpass', 4000, 0.7, k.hit(0.25, 0.001, 0.015))); }],
  nav: [0.07, 1, null, (k: SoundKit) => { k.tone('sine', 1760, k.hit(0.6, 0.002, 0.045)); }],
  lock: [0.34, 1, null, (k: SoundKit) => { for (const [f, at] of [[880, 0], [1320, 0.09], [1320, 0.17]]) k.tone('square', f, k.filter('lowpass', 2600, 1, k.hit(0.4, 0.003, 0.07, k.out, at))); }],
  warn: [0.62, 1, null, (k: SoundKit) => { for (const at of [0, 0.26]) k.tone('sawtooth', [[at, 415], [at + 0.2, 350]], k.filter('lowpass', 1500, 3, k.hit(0.6, 0.01, 0.2, k.out, at))); }],
  pause: [0.4, 1, null, (k: SoundKit) => { k.tone('sine', [[0, 740], [0.3, 250]], k.hit(0.7, 0.005, 0.33)); }],
  resume: [0.4, 1, null, (k: SoundKit) => { k.tone('sine', [[0, 300], [0.25, 880]], k.hit(0.7, 0.01, 0.33)); }],
  restart: [1, 1, null, (k: SoundKit) => {
    [330, 440, 660, 880].forEach((f, i) => k.tone('triangle', f, k.hit(0.45, 0.005, 0.3, k.out, i * 0.09)));
    k.noise(k.filter('bandpass', [[0, 300], [0.6, 4200]], 1.4, k.gain([[0, 0.02], [0.5, 0.4], [0.9, 0]])));
  }],
};

/** Gema ngarai: pantulan awal dari dua dinding, lalu ekor panjang. */
export const ECHO = (k: SoundKit) => {
  const tail = k.filter('lowpass', [[0, 5200], [2.4, 700]], 0.5);
  for (const [at, g] of [[0.011, 0.5], [0.07, 0.65], [0.13, 0.5], [0.21, 0.42], [0.34, 0.3]]) k.noise(k.hit(g, 0.001, 0.02, tail, at));
  k.noise(k.gain([[0, 0.02], [0.05, 0.26], [2.5, 0]], tail));
};

export type LoopKind = 'tone' | 'noise' | 'impulse' | null;
export type Recipe = (kit: SoundKit) => void;
export type SoundName = keyof typeof table;
export const SOUNDS = table as unknown as Record<SoundName, Sound>;
