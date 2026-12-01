// HUD: hotbar, block picker, toast messages, fps/position readout.

import { HOTBAR, blockTiles, blockName } from './blocks.js';
import { blockIcon } from './icons.js';

export class Hud {
  constructor(atlas) {
    this.atlas = atlas;
    this.index = 0;
    this.slots = [];
    this.bar = document.getElementById('hotbar');
    this.fpsEl = document.getElementById('fps');
    this.posEl = document.getElementById('pos');
    this.toastEl = document.getElementById('toast');
    this.toastTimer = null;

    HOTBAR.forEach((id, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      slot.title = blockName(id);
      const tiles = blockTiles(id);
      const icon = blockIcon(atlas, [tiles[0], tiles[1]], 32);
      slot.appendChild(icon);
      const num = document.createElement('span');
      num.className = 'num';
      num.textContent = String(i + 1);
      slot.appendChild(num);
      slot.addEventListener('pointerdown', (e) => { e.preventDefault(); this.select(i); });
      this.bar.appendChild(slot);
      this.slots.push(slot);
    });

    this.select(0);
  }

  select(i) {
    if (i < 0 || i >= HOTBAR.length) return;
    this.index = i;
    this.slots.forEach((s, k) => s.classList.toggle('on', k === i));
  }

  cycle(dir) {
    this.select((this.index + dir + HOTBAR.length) % HOTBAR.length);
  }

  get block() { return HOTBAR[this.index]; }

  toast(msg) {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('show');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toastEl.classList.remove('show'), 1300);
  }

  setFps(v) { this.fpsEl.textContent = v + ' fps'; }

  setPos(x, y, z) {
    this.posEl.textContent = `${x.toFixed(0)}, ${y.toFixed(0)}, ${z.toFixed(0)}`;
  }
}
