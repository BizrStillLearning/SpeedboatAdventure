import type { AudioManager } from './AudioManager';
import type { SoundName } from './sounds';

export class UIAudioController {
  audio: AudioManager;

  constructor(audio: AudioManager) { this.audio = audio; }

  play(name: SoundName, volume: number) { this.audio.play(name, { bus: 'ui', volume, priority: 3 }); }
  click() { this.play('click', 0.35); }
  navigate() { this.play('nav', 0.12); }
  pause(paused: boolean) { this.play(paused ? 'pause' : 'resume', 0.35); }
}
