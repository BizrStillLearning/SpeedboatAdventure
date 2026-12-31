/** Slot berkapasitas tetap. Slot hanya dipakai lagi setelah umur partikelnya habis. */
export class ParticlePool {
  expires: Float64Array;
  cursor: number;
  active: number;
  dropped: number;

  constructor(capacity: number) { this.expires = new Float64Array(capacity); this.clear(); }

  clear() { this.expires.fill(0); this.cursor = 0; this.active = 0; this.dropped = 0; }

  /** Nomor slot kosong pertama, atau -1 bila penuh: partikel baru dilewati, yang hidup tidak ditimpa. */
  take(now: number, until: number) {
    const { expires } = this;
    while (this.cursor < expires.length && expires[this.cursor] > now) this.cursor++;
    if (this.cursor === expires.length) { this.dropped++; return -1; }
    expires[this.cursor] = until;
    this.active = Math.max(this.active, this.cursor + 1);
    return this.cursor++;
  }

  /** Awal frame: cari dari depan lagi, dan pendekkan rentang aktif. */
  settle(now: number) {
    this.cursor = 0;
    while (this.active > 0 && this.expires[this.active - 1] <= now) this.active--;
  }
}
