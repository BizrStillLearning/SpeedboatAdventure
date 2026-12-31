import * as THREE from 'three';
import { COMBAT } from '../core/config';
import { REDUCED_MOTION, clamp, lerp, smooth } from '../core/math';
import type { Game } from '../core/Game';
import type { Missile } from '../core/types';
import type { PlayerWeaponSystem } from '../player/PlayerWeaponSystem';

type Field = 'score' | 'wave' | 'speed' | 'armor' | 'lock' | 'alert';
interface Marker { element: HTMLElement; arrow: SVGElement; label: HTMLElement; phase: number; visible: boolean; text: string }

/** Angka dan penanda di atas permainan. DOM hanya disentuh saat nilainya berubah. */
export class HUD {
  fields: Record<Field, HTMLElement>;
  shown: Record<string, unknown>;
  classes: Record<string, boolean>;
  armorBox: HTMLElement; lock: HTMLElement; banner: HTMLElement; pain: HTMLElement; cliff: HTMLElement;
  pips: HTMLElement[]; fills: string[];
  markers: Marker[];
  v = new THREE.Vector3();
  hurt: number; heal: number; bannerTime: number;

  constructor(private stage: HTMLElement) {
    const $ = (q: string) => stage.querySelector<HTMLElement>(q)!;
    this.fields = { score: $('#score .value'), wave: $('#wave'), speed: $('#speed .value'), armor: $('#armor .value'), lock: $('#lock span'), alert: $('#alert') };
    this.shown = {}; this.classes = {};
    this.armorBox = $('#armor'); this.lock = $('#lock'); this.banner = $('#banner'); this.pain = $('#pain'); this.cliff = $('#cliff');
    this.fills = [];
    this.pips = Array.from({ length: COMBAT.flare.capacity }, () => $('#flares .pips').appendChild(document.createElement('i')));
    this.markers = Array.from({ length: 6 }, () => {
      const element = document.createElement('div');
      element.className = 'threat';
      element.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3l10 15H10z"/><circle cx="20" cy="26" r="3.5"/></svg><b></b>';
      $('#threats').append(element);
      return { element, arrow: element.firstElementChild as SVGElement, label: element.lastElementChild as HTMLElement, phase: 0, visible: false, text: '' };
    });
    this.reset();
  }

  reset() { this.hurt = 0; this.heal = 0; this.bannerTime = 0; this.banner.className = ''; }

  set(name: Field, value: string) { if (this.shown[name] !== value) this.fields[name].textContent = this.shown[name] = value; }
  toggle(element: HTMLElement, name: string, on: boolean) { const key = (element.id || element.className) + name; if (this.classes[key] !== on) element.classList.toggle(name, this.classes[key] = on); }

  announce(title: string, detail = '') {
    this.banner.innerHTML = `${title}<small>${detail}</small>`;
    this.banner.className = 'show'; this.bannerTime = 2.6;
  }

  /** Posisi layar sebuah titik dunia; front = false bila di belakang kamera. */
  project(position: THREE.Vector3, view: THREE.PerspectiveCamera) {
    const { v } = this;
    v.copy(position).applyMatrix4(view.matrixWorldInverse);
    const front = v.z < -0.5, side = Math.sign(v.x) || 1;
    v.applyMatrix4(view.projectionMatrix);
    return front ? { x: v.x, y: v.y, front } : { x: side, y: -0.6, front };
  }

  update(dt: number, { boat, score, waves, armor, flares, weapon, warning, camera, controller }: Game) {
    const W = this.stage.clientWidth, H = this.stage.clientHeight, { view } = camera;
    this.set('score', Math.round(score.value).toLocaleString('id-ID'));
    this.set('wave', waves.active ? `Gelombang ${waves.number}, sisa ${waves.remaining} musuh` : waves.number ? 'Gelombang berikutnya segera datang' : 'Bersiap');
    this.set('speed', String(Math.round(boat.speed * 4.6)));
    this.set('armor', String(armor.value));
    if (this.shown.bar !== armor.value) this.armorBox.style.setProperty('--armor', `${this.shown.bar = armor.value}%`);
    this.toggle(this.armorBox, 'low', armor.value <= 34);
    this.toggle(this.armorBox, 'heal', this.heal > 0);
    this.pips.forEach((pip, i) => {
      const fill = i < flares.count ? 1 : i === flares.count ? flares.timer / COMBAT.flare.reload : 0, text = fill.toFixed(2);
      if (this.fills[i] !== text) pip.style.setProperty('--fill', this.fills[i] = text);
    });
    if (this.shown.flares !== flares.count) { this.shown.flares = flares.count; this.pips[0].parentElement!.setAttribute('aria-label', `${flares.count} dari ${COMBAT.flare.capacity}`); }

    // Umpan balik kena tembak: hanya tepi layar, tengah tetap bersih.
    this.hurt = Math.max(0, this.hurt - dt * 1.8); this.heal -= dt;
    this.pain.style.opacity = this.hurt.toFixed(2);
    if (this.bannerTime > 0 && (this.bannerTime -= dt) <= 0) this.banner.className = '';
    const { level, side } = controller.cliff;
    this.cliff.style.opacity = (level > 0.25 ? level : 0).toFixed(2);
    this.toggle(this.cliff, 'left', side > 0);

    const near = warning.nearest;
    this.set('alert', !boat.alive ? '' : near < Infinity ? `Rudal ${Math.round(near)} m` : level > 0.45 ? `Awas tebing ${side > 0 ? 'kiri' : 'kanan'}` : warning.locking ? 'Dibidik rudal' : '');
    this.toggle(this.fields.alert, 'hot', near < 90);
    this.drawLock(weapon, view, W, H);
    this.markers.forEach((marker, i) => this.drawThreat(marker, warning.threats[i], dt, view, W, H));
  }

  drawLock({ target, locked }: PlayerWeaponSystem, view: THREE.PerspectiveCamera, W: number, H: number) {
    const { lock } = this;
    const on = !!target;
    if (this.shown.lockOn !== on) lock.style.visibility = (this.shown.lockOn = on) ? 'visible' : 'hidden';
    if (!target) return;
    const distance = target.position.distanceTo(view.position), p = this.project(target.position, view);
    lock.style.transform = `translate(${(p.x + 1) / 2 * W}px, ${(1 - p.y) / 2 * H}px)`;
    lock.style.setProperty('--ring', `${clamp(H * 9 / distance, 34, 150).toFixed(0)}px`);
    lock.style.setProperty('--health', `${(target.health / target.maxHealth * 100).toFixed(0)}%`);
    this.toggle(lock, 'locked', locked);
    this.set('lock', `${target.kind.name} ${Math.round(distance)} m`);
  }

  /** Penanda rudal: di atas rudal bila terlihat, di tepi layar dengan panah bila di luar pandangan. */
  drawThreat(marker: Marker, missile: Missile | undefined, dt: number, view: THREE.PerspectiveCamera, W: number, H: number) {
    const { element, arrow, label } = marker, on = !!missile;
    if (marker.visible !== on) element.style.visibility = (marker.visible = on) ? 'visible' : 'hidden';
    if (!missile) return;
    const distance = missile.distance ?? 200, danger = smooth(190, 30, distance), p = this.project(missile.mesh.position, view);
    const limitX = 1 - 2 * Math.max(62, W * 0.06) / W, inside = p.front && Math.abs(p.x) < limitX && p.y < 0.62 && p.y > -0.42;
    let { x, y } = p, angle = 0;
    if (!inside) { // tarik ke bingkai aman sepanjang garis dari titik bidik
      const cx = 0, cy = 0.1, k = Math.min(limitX / Math.max(Math.abs(x - cx), 1e-3), 0.52 / Math.max(Math.abs(y - cy), 1e-3), 1);
      angle = Math.atan2((x - cx) * W, (y - cy) * H);
      x = cx + (x - cx) * k; y = cy + (y - cy) * k;
    }
    marker.phase += dt * lerp(5, 26, danger);
    element.style.transform = `translate(${((x + 1) / 2 * W).toFixed(1)}px, ${((1 - y) / 2 * H).toFixed(1)}px)`;
    element.style.setProperty('--size', (0.8 + danger * 0.55).toFixed(2));
    element.style.color = danger > 0.55 ? '#ff6a55' : '#ffc37a';
    arrow.style.transform = inside ? 'translateY(-26px) rotate(180deg)' : `rotate(${angle.toFixed(2)}rad)`;
    arrow.style.opacity = (REDUCED_MOTION ? 1 : 0.68 + 0.32 * Math.sin(marker.phase)).toFixed(2);
    const text = `${Math.round(distance)} m`;
    if (marker.text !== text) label.textContent = marker.text = text;
  }
}
