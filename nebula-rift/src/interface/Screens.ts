import type { Game } from '../core/Game';
import type { StateName } from '../core/types';

/** Layar awal, jeda, dan game over. Masing-masing satu elemen yang ditampilkan menurut keadaan. */
export class Screens {
  panels: Partial<Record<StateName, HTMLElement>>;
  pauseButton: HTMLButtonElement;
  $: (q: string) => HTMLElement;

  constructor(private stage: HTMLElement, { onPlay, onResume, onRestart, onPause }: Record<'onPlay' | 'onResume' | 'onRestart' | 'onPause', () => void>) {
    const $ = (q: string) => stage.querySelector<HTMLElement>(q)!;
    this.panels = { menu: $('#start'), paused: $('#paused'), over: $('#over') };
    this.pauseButton = $('#pause') as HTMLButtonElement; this.$ = $;
    $('#play').addEventListener('click', onPlay);
    $('#resume').addEventListener('click', onResume);
    for (const b of stage.querySelectorAll<HTMLElement>('.restart')) b.addEventListener('click', onRestart);
    this.pauseButton.addEventListener('click', onPause);
  }

  show(state: StateName, { score, waves, enemies, reason, record }: Game) {
    this.$('#message').textContent = ''; // pesan memuat selesai tugasnya
    this.stage.dataset.state = state;
    for (const [name, panel] of Object.entries(this.panels)) panel.hidden = name !== state;
    this.pauseButton.disabled = state !== 'playing';
    if (state === 'menu') this.$('#best').textContent = score.best ? `Skor terbaik ${score.best.toLocaleString('id-ID')}` : '';
    if (state === 'paused') this.$('#reason').textContent = reason;
    if (state === 'over') {
      this.$('#final').textContent = score.value.toLocaleString('id-ID');
      this.$('#record').textContent = record ? 'Rekor baru' : `Skor terbaik ${score.best.toLocaleString('id-ID')}`;
      this.$('#tally').textContent = `Gelombang ${waves.number}, ${enemies.destroyed} musuh hancur`;
    }
    const focus = this.panels[state]?.querySelector('button');
    if (focus) focus.focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur();
  }
}
