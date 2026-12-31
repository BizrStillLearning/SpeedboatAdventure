import { lerp } from '../core/math';

/*
 * MUSUH: pesawat dan tank dari kumpulan tetap, digerakkan satu state machine.
 */
/** Angka kesulitan untuk satu gelombang. Semua naik perlahan dan berhenti di batas, supaya selalu ada ruang menghindar. */
export const difficulty = (wave: number) => {
  const t = 1 - Math.exp(-(wave - 1) / 5); // 0 di gelombang pertama, mendekati 1
  return {
    aircraft: Math.min(6, 2 + Math.floor(wave * 0.5)), tanks: wave < 3 ? 0 : Math.min(4, Math.floor((wave - 1) / 2)),
    health: 1 + 1.1 * t, speed: 1 + 0.35 * t, aim: lerp(1.15, 0.65, t), cooldown: lerp(4.2, 2, t), evade: lerp(0.2, 0.75, t),
    missiles: 1 + Math.min(3, Math.floor(wave / 3)), launchGap: lerp(3.4, 1.1, t), salvo: wave < 5 ? 1 : 2,
    missileSpeed: lerp(50, 62, t), missileTurn: lerp(0.5, 0.64, t), burst: Math.round(lerp(5, 11, t)), spread: lerp(2.6, 1.3, t),
  };
};

export type Rules = ReturnType<typeof difficulty>;
