import { clamp } from '../core/math';
import type { Dispatch, InputSource } from './InputManager';

/** Satu bidang geser: titik nolnya di tempat jari pertama kali menyentuh, jadi jempol tidak perlu mencari pusatnya. */
class Slider {
  value = 0;
  private pointer: number | null = null;
  private origin = 0;

  constructor(private pad: HTMLElement, private axis: 'x' | 'y') {
    const at = (e: PointerEvent) => axis === 'x' ? e.clientX : e.clientY;
    pad.addEventListener('pointerdown', e => {
      if (this.pointer !== null) return; // jari kedua di bidang yang sama diabaikan
      e.preventDefault();
      this.pointer = e.pointerId; this.origin = at(e);
      try { pad.setPointerCapture(e.pointerId); } catch { /* sentuhan sudah berakhir */ }
      this.show(0);
    });
    pad.addEventListener('pointermove', e => {
      if (e.pointerId !== this.pointer) return;
      const travel = (axis === 'x' ? pad.clientWidth : pad.clientHeight) * 0.3; // jarak geser untuk nilai penuh
      const raw = clamp((at(e) - this.origin) / Math.max(travel, 1), -1, 1), size = Math.abs(raw);
      this.show(size < 0.08 ? 0 : Math.sign(raw) * (size - 0.08) / 0.92); // getaran jari kecil bukan perintah
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) pad.addEventListener(type, e => { if (e.pointerId === this.pointer) this.release(); });
  }

  release() { this.pointer = null; this.show(0); }

  private show(value: number) { this.value = value; this.pad.style.setProperty('--at', value.toFixed(3)); this.pad.classList.toggle('held', this.pointer !== null); }
}

/** Kemudi di jempol kiri, gas dan rem di jempol kanan, flare di dekat jempol kanan. Semua bisa ditekan bersamaan. */
export class TouchInput implements InputSource {
  private steer: Slider;
  private throttle: Slider;

  constructor(stage: HTMLElement, dispatch: Dispatch, onUse: () => void) {
    const $ = (q: string) => stage.querySelector<HTMLElement>(q)!;
    this.steer = new Slider($('#steer'), 'x');
    this.throttle = new Slider($('#throttle'), 'y');
    $('#flare').addEventListener('pointerdown', e => { e.preventDefault(); dispatch('flare'); }); // saat menyentuh, bukan saat dilepas
    addEventListener('pointerdown', e => { if (e.pointerType === 'touch') onUse(); }, true);
    addEventListener('contextmenu', e => { if (stage.dataset.input === 'touch') e.preventDefault(); }); // tekan lama
  }

  read() { return { steer: -this.steer.value || 0, throttle: -this.throttle.value || 0 }; } // kiri dan atas = positif

  clear() { this.steer.release(); this.throttle.release(); }
}
