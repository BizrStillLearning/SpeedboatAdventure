import type { StateName } from './types';

/** Keadaan permainan dan perpindahan yang diizinkan. */
export class GameState {
  static NEXT: Record<StateName, StateName[]> = { menu: ['playing'], playing: ['paused', 'dying', 'playing'], paused: ['playing', 'dying'], dying: ['over', 'playing', 'paused'], over: ['playing'] };
  name: StateName = 'menu';

  constructor(private onChange: (name: StateName, from: StateName) => void) {}

  is(...names: StateName[]) { return names.includes(this.name); }

  go(name: StateName) {
    if (!GameState.NEXT[this.name].includes(name)) return false;
    const from = this.name;
    this.name = name;
    this.onChange(name, from);
    return true;
  }
}
