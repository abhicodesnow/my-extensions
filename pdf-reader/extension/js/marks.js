// Everything you put on a page: highlights, notes, drawings, text, stamps. Kept in the PDF's own units, so they stay put at any
// zoom, crop or theme.
import { get, newId, set } from './store.js';
import { bounds, drawShape, hits, isShape } from './shapes.js';
export const COLOURS = { yellow: '#ffd84d', green: '#7be38b', blue: '#7cc4ff', pink: '#ff9ecb', red: '#e5484d', black: '#1d2026' };
export const hexOf = (m) => m.hex ?? COLOURS[m.colour] ?? COLOURS.yellow;
export const KINDS = { mark: 'Highlight', underline: 'Underline', strike: 'Strikethrough', squiggly: 'Squiggly line', note: 'Note', ink: 'Drawing', rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line', arrow: 'Arrow', callout: 'Callout', text: 'Text', stamp: 'Stamp', image: 'Picture', measure: 'Measurement', redact: 'To be redacted' };
const $ = (id) => document.getElementById(id);
const ME = newId(); // this tab, to tell its own saves from another tab's

export const topOf = (m) => m.rects?.[0][1] ?? bounds(m)[3];

export class Marks {
  constructor(app) {
    Object.assign(this, { app, list: [], pins: [], placing: false, colour: 'yellow' });
    this.palette = $('palette'); this.card = $('markcard'); this.text = this.card.querySelector('textarea');
    for (const box of [this.palette, this.card]) for (const [name, c] of Object.entries(COLOURS).slice(0, box === this.palette ? 4 : 6)) {
      const b = document.createElement('button'); b.className = 'swatch'; b.dataset.colour = name; b.style.setProperty('--c', c); b.title = b.ariaLabel = box === this.palette ? `Highlight ${name}` : `Make it ${name}`; box.querySelector('.swatches').append(b);
    }
    this.palette.addEventListener('pointerdown', (e) => e.preventDefault()); // keep the selection
    this.palette.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.colour) this.highlight(b.dataset.colour); else if (b.name === 'note') this.highlight(this.colour, true); else if (b.name === 'redact') this.redact(); else if (b.name !== 'copy') this.highlight(b.name === 'strike' ? 'red' : this.colour, false, b.name); else { navigator.clipboard.writeText(this.selected().map((s) => s.text).join('\n\n')); app.toast('Copied'); this.palette.hidden = true; } });
    this.card.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.colour) { const m = this.open; m.colour = b.dataset.colour; if (m.hex) m.hex = COLOURS[m.colour]; this.changed('Colour'); this.edit(m); } else if (b.name === 'remove') { this.remove(this.open.id); } else this.close(); });
    this.text.addEventListener('input', () => { this.open.note = this.text.value; this.changed('Note'); });
    addEventListener('pointerdown', (e) => { if (!this.card.hidden && !this.card.contains(e.target) && !e.target.closest('.sticky, .handles')) this.close(); }, true);
    document.addEventListener('selectionchange', () => { if (getSelection().isCollapsed) this.palette.hidden = true; });
    const offer = () => setTimeout(() => this.offer()); addEventListener('pointerup', (e) => !this.palette.contains(e.target) && offer()); addEventListener('keyup', (e) => e.shiftKey && offer());
    chrome.storage.onChanged.addListener((c) => { const v = c[this.name]?.newValue; if (v && v.by !== ME && !app.session.edited) { this.list = v.list; this.pins = v.pins; this.refresh(); app.session.now = app.session.snapshot(); } }); // the same PDF in another tab
  }
  async load(key, found = {}) { this.name = `marks:${key}`; const v = await get(this.name, found); this.list = v.list ?? []; this.pins = v.pins ?? []; this.refresh(); }
  // Once pages have been moved or edited, page numbers no longer fit the original file, so its own record is left as it was.
  changed(label) { this.refresh(); this.app.session.record(label); clearTimeout(this.saving); this.saving = setTimeout(() => this.save(), 250); }
  save() { clearTimeout(this.saving); this.saving = 0; return this.name && !this.app.session.edited && set(this.name, { list: this.list, pins: this.pins, by: ME }); }
  refresh() { for (const pane of this.app.panes()) for (let n = 1; n <= pane.viewer.pagesCount; n++) { const v = pane.view(n); if (v?.div.querySelector('.canvasWrapper')) this.draw(v, n); } this.app.marksChanged(); }

  // --- From the selection to rectangles on pages
  selected() {
    const sel = getSelection(); if (sel.isCollapsed || !sel.rangeCount) return [];
    const range = sel.getRangeAt(0), out = [];
    for (const pane of this.app.panes()) for (const layer of pane.pages.querySelectorAll('.textLayer')) {
      if (!range.intersectsNode(layer)) continue;
      const div = layer.closest('.page'), page = +div.dataset.pageNumber, view = pane.view(page), box = div.getBoundingClientRect(), rects = [];
      let text = '', prev = null;
      const walk = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
      for (let node; (node = walk.nextNode());) {
        if (!range.intersectsNode(node)) continue;
        const r = document.createRange(); r.selectNodeContents(node);
        if (node === range.startContainer) r.setStart(node, range.startOffset); if (node === range.endContainer) r.setEnd(node, range.endOffset);
        const s = r.toString(); if (!s) continue;
        for (const b of r.getClientRects()) {
          if (b.width < 1 || b.height < 2) continue;
          const last = rects.at(-1), level = last && Math.min(last.bottom, b.bottom) - Math.max(last.top, b.top) > 0.6 * Math.min(last.bottom - last.top, b.height);
          if (level && b.left - last.right < b.height * 1.5 && b.left >= last.left - 2) { last.right = Math.max(last.right, b.right); last.top = Math.min(last.top, b.top); last.bottom = Math.max(last.bottom, b.bottom); }
          else rects.push({ left: b.left, top: b.top, right: b.right, bottom: b.bottom });
        }
        const b = r.getBoundingClientRect();
        // A new line: words split over it are joined again, other lines get a space.
        if (prev && Math.abs(b.top - prev.top) > prev.height * 0.6) text = /\p{Ll}-$/u.test(text) && /^\p{Ll}/u.test(s) ? text.slice(0, -1) : `${text} `;
        else if (prev && b.left - prev.right > prev.height * 0.15 && !/\s$/.test(text) && !/^\s/.test(s)) text += ' ';
        text += s; if (b.width) prev = b;
      }
      text = text.replace(/\s+/g, ' ').trim();
      if (text && rects.length) out.push({ pane, page, text, rects: rects.map((q) => { const [x0, y0] = view.getPagePoint(q.left - box.left, q.top - box.top), [x1, y1] = view.getPagePoint(q.right - box.left, q.bottom - box.top); return [x0, y0, x1, y1].map((v) => Math.round(v * 100) / 100); }) });
    }
    return out;
  }
  offer() {
    const sel = getSelection(); if (sel.isCollapsed || !sel.rangeCount || !sel.anchorNode?.parentElement?.closest('.textLayer')) return;
    const r = [...sel.getRangeAt(0).getClientRects()].filter((b) => b.width > 1).at(-1); if (!r) return;
    this.palette.hidden = false;
    const w = this.palette.offsetWidth; Object.assign(this.palette.style, { left: `${Math.max(8, Math.min(innerWidth - w - 8, r.right - w / 2))}px`, top: `${r.bottom + 52 > innerHeight ? r.top - 48 : r.bottom + 8}px` });
  }
  redact() { const parts = this.selected(); getSelection().removeAllRanges(); this.palette.hidden = true; if (!parts.length) return false; // a little lower than the line, so its neighbours aren't touched
    for (const { page, rects } of parts) for (const [x0, y0, x1, y1] of rects) { const h = Math.abs(y0 - y1) * 0.14; this.list.push({ id: newId(), kind: 'redact', page, box: [x0 + 0.3, Math.min(y0, y1) + h, x1 - 0.3, Math.max(y0, y1) - h], hex: '#000000', note: '', at: Date.now() }); } this.changed('Mark for redaction'); return true; }
  highlight(colour, withNote, kind = 'mark') {
    const parts = this.selected(); if (!parts.length) return false;
    if (kind === 'mark') this.colour = colour;
    const made = parts.map(({ page, text, rects }) => ({ id: newId(), kind, page, text, rects, colour, note: '', at: Date.now() }));
    this.list.push(...made); getSelection().removeAllRanges(); this.palette.hidden = true; this.changed(KINDS[kind]);
    if (withNote) this.edit(made[0], parts[0].pane);
    return true;
  }
  sticky(pane, { page, x, y }) { const m = { id: newId(), kind: 'note', page, x, y, colour: 'yellow', note: '', at: Date.now() }; this.list.push(m); this.changed('Note'); this.edit(m, pane); }
  remove(id) { this.list = this.list.filter((m) => m.id !== id); this.close(); this.changed('Delete'); }

  // --- On the page
  draw(view, n) {
    const { div, viewport: vp } = view, pct = (v, of) => `${(v / of) * 100}%`;
    div.querySelectorAll(':scope > .marks, :scope > .stickies, :scope > .shapes').forEach((e) => e.remove());
    const mine = this.list.filter((m) => m.page === n); this.app.tools.frame(view, n); if (!mine.length) return;
    const under = document.createElement('div'), over = document.createElement('div'); under.className = 'marks'; over.className = 'stickies';
    let svg = null;
    for (const m of mine) {
      const hex = hexOf(m);
      if (isShape(m)) { if (!svg) { svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'shapes'); svg.setAttribute('viewBox', `0 0 ${vp.width} ${vp.height}`); svg.setAttribute('preserveAspectRatio', 'none'); } drawShape(m, vp, hex, svg).classList.toggle('pic', m.kind === 'image' && !m.sign); }
      for (const q of m.rects ?? []) {
        const [ax, ay] = vp.convertToViewportPoint(q[0], q[1]), [bx, by] = vp.convertToViewportPoint(q[2], q[3]), e = document.createElement('div'); e.className = m.kind;
        Object.assign(e.style, { left: pct(Math.min(ax, bx), vp.width), top: pct(Math.min(ay, by), vp.height), width: pct(Math.abs(bx - ax), vp.width), height: pct(Math.abs(by - ay), vp.height) });
        e.style.setProperty('--c', hex); under.append(e);
      }
      if (m.kind !== 'note' && !m.note) continue;
      const b = document.createElement('button'), top = bounds(m); b.className = 'sticky'; b.dataset.id = m.id; b.title = m.note || 'Empty note'; b.style.setProperty('--c', hex); b.classList.toggle('done', !!m.resolved);
      const [x, y] = m.kind === 'note' ? vp.convertToViewportPoint(m.x, m.y) : isShape(m) ? vp.convertToViewportPoint(top[2], top[3]) : [vp.width, vp.convertToViewportPoint(0, m.rects[0][1])[1]];
      Object.assign(b.style, { left: pct(Math.min(Math.max(x, 0), vp.width), vp.width), top: pct(y, vp.height) });
      over.append(b);
    }
    div.append(under, over); if (svg) div.append(svg);
  }
  hit({ page, x, y }) { return this.list.findLast((m) => m.page === page && (isShape(m) ? hits(m, x, y) : m.rects?.some(([a, b, c, d]) => x >= Math.min(a, c) && x <= Math.max(a, c) && y >= Math.min(b, d) - 1 && y <= Math.max(b, d) + 1))); }
  edit(m, pane = this.pane) {
    this.open = m; this.pane = pane;
    const div = pane.view(m.page).div, e = div.querySelector(`.sticky[data-id="${m.id}"]`)?.getBoundingClientRect() ?? (() => { const vp = pane.view(m.page).viewport, r = div.getBoundingClientRect(), b = m.rects ? [m.rects.at(-1)[0], Math.min(m.rects.at(-1)[1], m.rects.at(-1)[3]), m.rects.at(-1)[2], Math.max(m.rects.at(-1)[1], m.rects.at(-1)[3])] : bounds(m), [ax, ay] = vp.convertToViewportPoint(b[0], b[1]), [bx, by] = vp.convertToViewportPoint(b[2], b[3]); return { left: r.left + (m.rects ? Math.max(ax, bx) : (ax + bx) / 2), bottom: r.top + Math.max(ay, by) + (m.rects ? 0 : 6), top: r.top + Math.min(ay, by) - (m.rects ? 0 : 6) }; })();
    this.card.hidden = false; this.text.value = m.note ?? ''; this.card.querySelector('.swatches').hidden = m.kind === 'image' || m.kind === 'redact';
    this.card.querySelectorAll('.swatch').forEach((b) => b.setAttribute('aria-pressed', m.hex ? COLOURS[b.dataset.colour] === m.hex : b.dataset.colour === m.colour));
    const h = this.card.offsetHeight, w = this.card.offsetWidth;
    Object.assign(this.card.style, { left: `${Math.max(8, Math.min(innerWidth - w - 24, e.left - w / 2))}px`, top: `${Math.max(8, e.bottom + h + 14 > innerHeight ? e.top - h - 8 : e.bottom + 8)}px` });
    if (m.kind === 'note' && !m.note) this.text.focus();
  }
  close() { if (this.open?.kind === 'note' && !this.open.note.trim()) { const id = this.open.id; this.open = null; this.list = this.list.filter((m) => m.id !== id); this.changed('Note'); } if (!this.card.hidden && this.card.contains(document.activeElement)) this.pane?.scroller.focus({ preventScroll: true }); this.open = null; this.card.hidden = true; }

  // --- Out again
  sorted() { return [...this.list].sort((a, b) => a.page - b.page || topOf(b) - topOf(a)); }
  markdown(title, url) {
    const clean = (s) => s.replace(/\s+/g, ' ').trim(), out = [`# ${clean(title)}`, ''];
    if (/^https?:/.test(url ?? '')) out.push(`Source: <${url}>`, '');
    let page = 0;
    for (const m of this.sorted()) {
      if (isShape(m) && !m.note?.trim() && !['text', 'callout'].includes(m.kind)) continue;
      if (m.page !== page) out.push(`## Page ${(page = m.page)}`, '');
      if (m.kind === 'note') out.push(`**Note:** ${clean(m.note)}`, '');
      else if (isShape(m)) out.push(`**${KINDS[m.kind]}:** ${clean([['text', 'callout'].includes(m.kind) ? m.text : '', m.note].filter(Boolean).join(' — '))}`, '');
      else { out.push(`> ${clean(m.text)}`, `>`, `> — *${m.kind === 'mark' ? m.colour ?? 'highlight' : KINDS[m.kind].toLowerCase()}*`, ''); if (m.note.trim()) out.push(`**Note:** ${clean(m.note)}`, ''); }
    }
    return out.join('\n');
  }
}
