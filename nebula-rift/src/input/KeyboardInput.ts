import type { Action, Dispatch, InputSource } from './InputManager';

export class KeyboardInput implements InputSource {
  static HELD: Record<string, string> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
  static ACTIONS: Record<string, Action> = { f: 'flare', ' ': 'pause', r: 'restart', m: 'mute', escape: 'close' };
  private held = new Set<string>();

  constructor(dispatch: Dispatch, onUse: () => void, target: EventTarget = window) {
    target.addEventListener('keydown', event => {
      const e = event as KeyboardEvent, action = KeyboardInput.ACTIONS[e.key.toLowerCase()];
      if (e.ctrlKey || e.metaKey || e.altKey || (e.target as HTMLInputElement | null)?.type === 'range') return;
      const hold = KeyboardInput.HELD[e.key];
      if (hold) { onUse(); this.held.add(hold); e.preventDefault(); return; }
      if (action && !e.repeat && dispatch(action)) { onUse(); e.preventDefault(); }
    });
    target.addEventListener('keyup', e => this.held.delete(KeyboardInput.HELD[(e as KeyboardEvent).key]));
    target.addEventListener('blur', () => this.clear());
  }

  read() {
    const on = (key: string) => Number(this.held.has(key));
    return { steer: on('left') - on('right'), throttle: on('up') - on('down') };
  }

  clear() { this.held.clear(); }
}
