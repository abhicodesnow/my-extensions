// The strip along the scroll bar: your pins, and ticks where a search found something.
import { words } from './text.js';
const COLOURS = ['#ffb020', '#ff5d73', '#4f9dff', '#35c98a', '#b07cff'];

export class Rail {
  constructor(pane, { pins, onJump, onRemove }) {
    Object.assign(this, { pane, pins, matches: [] });
    this.el = document.createElement('div'); this.el.className = 'rail';
    this.heat = document.createElement('canvas'); this.heat.className = 'heat';
    this.el.append(this.heat); pane.el.append(this.el);
    this.el.addEventListener('click', (e) => { const b = e.target.closest('.pin'); if (b) onJump(pane, this.pins()[b.dataset.i]); });
    this.el.addEventListener('contextmenu', (e) => { const b = e.target.closest('.pin'); if (b) { e.preventDefault(); onRemove(+b.dataset.i); } });
    for (const type of ['scalechanging', 'pagesloaded', 'pagesinit']) pane.bus.on(type, () => this.soon());
    new ResizeObserver(() => this.soon()).observe(pane.pages);
    pane.bus.on('updatefindmatchescount', () => this.search()); pane.bus.on('updatefindcontrolstate', () => this.search()); pane.bus.on('find', () => (this.searching = true)); pane.bus.on('findbarclose', () => { this.searching = false; this.search(); });
  }
  soon() { cancelAnimationFrame(this.due); this.due = requestAnimationFrame(() => this.draw()); }

  // Where each match is on its page: PDF.js says at which letter of the page's text, and the words' places turn that into a height.
  async search() {
    const run = (this.run = {}), { pageMatches } = this.pane.finder, out = [];
    if (!this.searching) { this.matches = []; return this.soon(); }
    for (let p = 0; p < pageMatches.length; p++) {
      if (!pageMatches[p]?.length) continue;
      const items = await words(this.pane.pdf, p + 1);
      let seen = 0, k = 0;
      for (const at of pageMatches[p]) {
        while (k < items.length - 1 && seen + items[k].str.length <= at) seen += items[k++].str.length; // line breaks aren't counted
        if (items[k]) out.push({ page: p + 1, top: items[k].y + items[k].h });
      }
      if (this.run !== run) return;
    }
    this.matches = out; this.soon();
  }

  draw() {
    const { pane, heat } = this, h = this.el.clientHeight, w = this.el.clientWidth, dpr = devicePixelRatio;
    if (!pane.pdf || !h || !pane.viewer.pagesCount) return;
    heat.width = w * dpr; heat.height = h * dpr;
    const ctx = heat.getContext('2d'); ctx.scale(dpr, dpr); ctx.fillStyle = getComputedStyle(this.el).getPropertyValue('--heat') || '#ff9f1c';
    ctx.globalAlpha = this.matches.length > 400 ? 0.35 : 0.8; // many matches on top of each other glow brighter: that's the heat
    for (const m of this.matches) ctx.fillRect(3, pane.fraction(m.page, m.top) * h - 1, w - 6, 2);
    this.el.dataset.matches = this.matches.length;
    this.el.querySelectorAll('.pin').forEach((b) => b.remove());
    this.pins().forEach((p, i) => {
      const b = document.createElement('button'); b.className = 'pin'; b.dataset.i = i; b.style.top = `${pane.fraction(p.page, p.top) * h}px`; b.style.setProperty('--c', COLOURS[p.colour % COLOURS.length]);
      b.dataset.label = `Page ${p.page} · right-click removes`; b.setAttribute('aria-label', `Go to pin on page ${p.page}`);
      this.el.append(b);
    });
  }
}
