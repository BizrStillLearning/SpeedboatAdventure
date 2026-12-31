import { clamp } from '../core/math';
import type { Controls } from '../core/types';

export type Action = 'flare' | 'pause' | 'restart' | 'mute' | 'close';
/** false = perintah tidak berlaku sekarang, jadi peristiwanya dibiarkan untuk browser. */
export type Dispatch = (action: Action) => boolean;

/** Satu alat kendali. Semua sumber menghasilkan nilai yang sama, jadi permainan tidak tahu alat mana yang dipakai. */
export interface InputSource {
  read(): Controls;
  /** Lepaskan semua tombol dan sentuhan. */
  clear(): void;
}

export class InputManager {
  constructor(private sources: InputSource[]) {}

  /** steer positif = kiri (+X), throttle positif = gas. */
  read(): Controls {
    let steer = 0, throttle = 0;
    for (const s of this.sources) { const c = s.read(); steer += c.steer; throttle += c.throttle; }
    return { steer: clamp(steer, -1, 1), throttle: clamp(throttle, -1, 1) };
  }

  clear() { for (const s of this.sources) s.clear(); }
}
