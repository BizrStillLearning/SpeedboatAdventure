import type { AudioManager, VolumeName } from '../audio/AudioManager';

/** Volume dan senyap. */
export class SettingsPanel {
  button: HTMLElement; panel: HTMLElement; muted: HTMLInputElement;

  constructor(stage: HTMLElement, private audio: AudioManager) {
    const $ = (q: string) => stage.querySelector<HTMLElement>(q)!, inputs = [...stage.querySelectorAll<HTMLInputElement>('#mixer input')];
    this.button = $('#sound'); this.panel = $('#mixer'); this.muted = $('#mixer [name=muted]') as HTMLInputElement;
    for (const input of inputs) {
      if (input === this.muted) { input.checked = audio.muted; input.addEventListener('change', () => this.mute(input.checked)); continue; }
      const name = input.name as VolumeName;
      input.value = String(audio.volumes[name]);
      input.addEventListener('input', () => { audio.setVolume(name, Number(input.value)); audio.ui?.navigate(); });
    }
    this.button.addEventListener('click', () => { this.open(!!this.panel.hidden); audio.ui?.click(); });
    for (const b of stage.querySelectorAll('button')) { b.addEventListener('pointerenter', () => audio.ui?.navigate()); b.addEventListener('focus', () => audio.ui?.navigate()); }
    this.show();
  }

  open(value: boolean) { this.panel.hidden = !value; this.button.setAttribute('aria-expanded', String(value)); }

  mute(value: boolean) { this.audio.setMuted(value); this.muted.checked = value; this.show(); if (!value) this.audio.ui?.click(); }

  show() { this.button.querySelector('path')!.setAttribute('d', this.audio.muted ? 'M3 7.5v5h3l4 3.5v-12L6 7.5zM13.5 8l4 4M17.5 8l-4 4' : 'M3 7.5v5h3l4 3.5v-12L6 7.5zM13 7.5q2 2.5 0 5M15.5 5q4 5 0 10'); }
}
