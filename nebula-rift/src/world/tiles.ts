import { CONFIG } from '../core/config';

/*
 * MATERIAL LIBRARY: satu instance per material, dipakai bersama semua objek.
 */
/** Skala tekstur = ubin per satuan jarak. Jumlah ubin per periode dibulatkan agar tekstur ikut menyambung. */
export const tiles = (size: number) => (Math.round(CONFIG.period / size) / CONFIG.period).toFixed(10);
