// The editing tools: drawing, typing, stamping, marking for redaction, changing text, measuring; and selecting, moving and resizing.
import { bounds, drawShape, fitTo, fontCss, hits, isShape, isSolid, moveBy, norm, textWidth } from './shapes.js';
import { colours, fieldAt, look } from './detect.js';
import { lines, words } from './text.js';
import { KINDS, hexOf } from './marks.js';
import { get, newId, set } from './store.js';

const KEEP = new Set(['ink', 'redact', 'edit', 'fill', 'mark', 'underline', 'strike', 'squiggly', 'check', 'cross', 'distance', 'perimeter', 'area']); // these stay on until you put them down
const HINTS = {
  ink: 'Draw on the page', rect: 'Drag to draw a rectangle', ellipse: 'Drag to draw an ellipse', line: 'Drag to draw a line', arrow: 'Drag from the tail to the point', callout: 'Drag from what you mean to where the text goes', text: 'Click where the text should start', redact: 'Drag a box over what must go. It is removed for good when you save',
  edit: 'Click a line of text to change it. On a scan, drag over the words to replace', fill: 'Click a line or box on the form and type. Tab goes on', check: 'Click where the tick goes', cross: 'Click where the cross goes', mark: 'Select text to highlight it', underline: 'Select text to underline it', strike: 'Select text to strike it out', squiggly: 'Select text to mark it',
  distance: 'Click two points', perimeter: 'Click point after point; double-click to finish', area: 'Click round the area; double-click to finish', calibrate: 'Click the two ends of something whose real length you know',
};
const UNITS = { cm: 2.54 / 72, mm: 25.4 / 72, in: 1 / 72, m: 0.0254 / 72, ft: 1 / 864 };

export class Tools {
  constructor(app) {
    Object.assign(this, { app, tool: null, payload: null, selected: null, busy: false, pages: new WeakMap(), scale: { per: UNITS.cm, unit: 'cm' } });
    this.style = { hex: '#e5484d', width: 2, size: 12, font: 'sans', opacity: 1, fill: false, ...JSON.parse(localStorage.style ?? '{}') };
    addEventListener('pointerdown', (e) => this.down(e), true);
    addEventListener('mousedown', (e) => { if (this.busy) e.preventDefault(); }, true); // no text selection while drawing
    addEventListener('pointermove', (e) => this.hover(e), { passive: true });
    addEventListener('dblclick', (e) => { const at = this.at(e); if (!at) return; if (this.points) { e.preventDefault(); e.stopPropagation(); return this.finish(); } const m = !this.tool && this.app.marks.hit(at); if (m && (m.kind === 'text' || m.kind === 'callout')) { e.preventDefault(); e.stopPropagation(); this.app.marks.close(); this.type(at.pane, m); } }, true);
    addEventListener('pointerup', () => { if (['mark', 'underline', 'strike', 'squiggly'].includes(this.tool)) setTimeout(() => { if (!getSelection().isCollapsed) app.marks.highlight(this.tool === 'mark' ? app.marks.colour : this.tool === 'strike' ? 'red' : 'green', false, this.tool); }); });
  }
  async load(key) { this.scale = await get(`scale:${key}`, { per: UNITS.cm, unit: 'cm' }); this.selected = null; this.pages = new WeakMap(); }

  pick(name, payload = null) {
    this.points = null; this.sketch?.remove(); this.guide(null);
    this.tool = name === this.tool && !payload ? null : name; this.payload = payload; this.select(null);
    if (this.tool) { document.body.dataset.tool = this.tool; if (HINTS[this.tool] || payload) this.app.toast((this.hinted = HINTS[this.tool] ?? 'Click where it should go'), { ms: 3500 }); } else { delete document.body.dataset.tool; if (this.hinted && this.hinted === document.querySelector('#toast p')?.textContent) document.getElementById('toast').hidden = true; }
    this.app.toolChanged();
  }
  drop() { const had = this.tool || this.selected || this.points; if (this.tool) this.pick(null); this.select(null); return !!had; }
  setStyle(change) {
    Object.assign(this.style, change); localStorage.style = JSON.stringify(this.style);
    const m = this.current; if (m) { for (const [k, v] of Object.entries(change)) if (k === 'fill') m.fill = v ? `${lighter(hexOf(m))}` : undefined; else if (k === 'hex' || k in m || k === 'opacity') m[k] = v; if (m.kind === 'text' || m.kind === 'callout') this.reflow(m); this.app.marks.changed('Style'); }
  }
  get current() { return this.app.marks.list.find((m) => m.id === this.selected); }

  at(e) { const pane = this.app.panes().find((p) => p.scroller.contains(e.target)); if (!pane) return null; const p = pane.pointAt(e.clientX, e.clientY); return p && { ...p, pane }; }
  px(at) { const [x, y] = at.view.viewport.convertToViewportPoint(at.x, at.y); return [x, y]; }
  picture(view) { const c = view.canvas; if (!c) return null; if (!this.pages.has(c)) this.pages.set(c, look(view)); return this.pages.get(c); }
  // A box from its top left corner as seen, and its size in points: right on turned pages too.
  boxAt(view, x, y, w, h) { const k = view.viewport.scale, a = view.getPagePoint(x, y), b = view.getPagePoint(x + w * k, y + h * k); return norm([...a, ...b]); }

  // --- Pointer
  down(e) {
    if (e.button || !this.app.pdf || e.target.closest?.('.editor, .sticky, button, input, select, textarea') || document.body.matches('.snapping, .placing')) return;
    const handle = e.target.closest?.('.handles i'); if (handle) return this.resize(e, handle.dataset.h);
    const at = this.at(e); if (!at) return; const t = this.tool;
    if (!t) {
      const m = this.app.marks.hit(at); if (!m || !isShape(m) || !(isSolid(m) || m.id === this.selected || m.kind === 'redact')) return;
      if (e.target.closest('a')) return; return this.move(e, at, m);
    }
    if (['mark', 'underline', 'strike', 'squiggly'].includes(t)) return;
    e.preventDefault(); e.stopPropagation(); this.busy = true; const end = () => { this.busy = false; };
    this.eatClick();
    if (['distance', 'perimeter', 'area', 'calibrate'].includes(t)) { end(); return this.point(at, e); }
    if (t === 'ink') return this.drag(e, at, { kind: 'ink', paths: [[[at.x, at.y]]], width: this.style.width }, (m, p) => { const path = m.paths[0], q = path.at(-1); if (Math.hypot(p.x - q[0], p.y - q[1]) > 0.7) path.push([p.x, p.y]); }, (m) => this.strokeDone(m), 0);
    if (t === 'rect' || t === 'ellipse' || t === 'redact') return this.drag(e, at, { kind: t, box: [at.x, at.y, at.x, at.y], width: this.style.width, hex: t === 'redact' ? '#000000' : undefined, fill: t !== 'redact' && this.style.fill ? lighter(this.style.hex) : undefined }, (m, p, ev) => { let { x, y } = p; if (ev.shiftKey) { const s = Math.max(Math.abs(x - at.x), Math.abs(y - at.y)); x = at.x + s * Math.sign(x - at.x); y = at.y + s * Math.sign(y - at.y); } m.box = [at.x, at.y, x, y]; }, (m) => { m.box = norm(m.box); this.add(m, at.pane); });
    if (t === 'line' || t === 'arrow') return this.drag(e, at, { kind: t, pts: [[at.x, at.y], [at.x, at.y]], width: this.style.width }, (m, p, ev) => (m.pts[1] = straight(m.pts[0], [p.x, p.y], ev.shiftKey)), (m) => this.add(m, at.pane));
    if (t === 'callout') return this.drag(e, at, { kind: 'callout', pts: [[at.x, at.y]], box: [at.x, at.y, at.x, at.y], text: '', size: this.style.size, font: this.style.font, width: Math.min(2, this.style.width) }, (m, p) => { const [x, y] = this.px({ ...at, x: p.x, y: p.y }); m.box = this.boxAt(at.view, x, y - m.size * at.view.viewport.scale, 90, m.size * 1.5); }, (m) => { this.list.push(m); this.pick(null); this.type(at.pane, m, true); });
    if (t === 'edit') return this.drag(e, at, { kind: 'redact', box: [at.x, at.y, at.x, at.y] }, (m, p) => (m.box = [at.x, at.y, p.x, p.y]), (m) => this.cover(at, norm(m.box)), 5, () => this.editLine(at));
    end();
    if (t === 'text') { const [x, y] = this.px(at), m = this.make(at, { kind: 'text', text: '', size: this.style.size, font: this.style.font, box: this.boxAt(at.view, x - 2 * at.view.viewport.scale, y - this.style.size * 0.7 * at.view.viewport.scale, 60, this.style.size * 1.5) }); this.list.push(m); this.pick(null); return this.type(at.pane, m, true); }
    if (t === 'fill') return this.fillAt(at);
    if (t === 'check' || t === 'cross') return this.tick(at, t);
    if (t === 'place') { const { w, h, ...rest } = this.payload, [x, y] = this.px(at), k = at.view.viewport.scale; const m = this.make(at, { ...rest, box: this.boxAt(at.view, x - (w * k) / 2, y - (h * k) / 2, w, h) }); if (!KEEP.has(t)) this.pick(null); return this.add(m, at.pane, true); }
  }
  get list() { return this.app.marks.list; }
  eatClick() { const stop = (e) => { e.preventDefault(); e.stopPropagation(); }; addEventListener('click', stop, { capture: true, once: true }); addEventListener('pointerup', () => setTimeout(() => removeEventListener('click', stop, true)), { once: true }); }
  make(at, m) { return { id: newId(), page: at.page, note: '', hex: this.style.hex, opacity: this.style.opacity < 1 ? this.style.opacity : undefined, at: Date.now(), ...Object.fromEntries(Object.entries(m).filter(([, v]) => v !== undefined)) }; }
  add(m, pane, made) { if (!made && !this.list.includes(m)) m = { ...m }; this.list.push(m); const again = KEEP.has(this.tool); if (!again) { if (this.tool) this.pick(null); this.selected = m.id; } this.app.marks.changed(KINDS[m.kind]); this.app.toolChanged(); return m; }

  // Follows the pointer on the page it started on, drawing as it goes.
  drag(e, at, start, step, done, least = 3, clicked) {
    const m = this.make(at, start), { view, pane } = at, host = this.canvas(view), [x0, y0] = [e.clientX, e.clientY]; let far = 0;
    const draw = () => { host.replaceChildren(); drawShape({ ...m, box: m.box && norm(m.box) }, view.viewport, hexOf(m), host); };
    const move = (ev) => { for (const q of ev.getCoalescedEvents?.().length ? ev.getCoalescedEvents() : [ev]) { const r = view.div.getBoundingClientRect(), [x, y] = view.getPagePoint(q.clientX - r.left, q.clientY - r.top); far = Math.max(far, Math.hypot(q.clientX - x0, q.clientY - y0)); step(m, { x, y }, ev); } draw(); };
    const up = () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); this.busy = false; host.remove(); if (far >= least) done(m, pane); else clicked?.(); };
    addEventListener('pointermove', move, true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true); draw();
  }
  canvas(view) { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), vp = view.viewport; s.setAttribute('class', 'shapes live'); s.setAttribute('viewBox', `0 0 ${vp.width} ${vp.height}`); view.div.append(s); return s; }
  strokeDone(m) { // strokes made one after the other are one drawing
    m.paths = [thin(m.paths[0], 0.25)]; if (m.paths[0].length === 1) m.paths[0].push([m.paths[0][0][0] + 0.1, m.paths[0][0][1]]);
    const last = this.list.at(-1); if (last?.kind === 'ink' && last.page === m.page && last.hex === m.hex && last.width === m.width && Date.now() - last.at < 1500) { last.paths = [...last.paths, m.paths[0]]; last.at = Date.now(); this.app.marks.changed('Drawing'); } else this.add(m);
  }

  // --- Selecting, moving, resizing
  select(m, pane) { if (this.selected === (m?.id ?? null)) return; this.selected = m?.id ?? null; if (pane) this.pane = pane; for (const p of this.app.panes()) for (const v of p.viewer.getCachedPageViews?.() ?? []) this.frame(v, v.id); this.app.toolChanged(); }
  frame(view, n) {
    view.div.querySelector(':scope > .handles')?.remove(); const m = this.current; if (!m || m.page !== n || !isShape(m)) return;
    const vp = view.viewport, h = document.createElement('div'); h.className = 'handles'; const b = bounds(m), [ax, ay] = vp.convertToViewportPoint(b[0], b[1]), [bx, by] = vp.convertToViewportPoint(b[2], b[3]), r = [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
    const put = (name, x, y) => { const i = document.createElement('i'); i.dataset.h = name; i.style.left = `${(x / vp.width) * 100}%`; i.style.top = `${(y / vp.height) * 100}%`; h.append(i); };
    if (m.kind === 'line' || m.kind === 'arrow' || m.kind === 'measure') m.pts.forEach((p, i) => put(`p${i}`, ...vp.convertToViewportPoint(...p)));
    else { const s = document.createElement('span'); Object.assign(s.style, { left: `${(r[0] / vp.width) * 100}%`, top: `${(r[1] / vp.height) * 100}%`, width: `${((r[2] - r[0]) / vp.width) * 100}%`, height: `${((r[3] - r[1]) / vp.height) * 100}%` }); h.append(s); put('nw', r[0], r[1]); put('ne', r[2], r[1]); put('sw', r[0], r[3]); put('se', r[2], r[3]); if (m.kind === 'callout') put('p0', ...vp.convertToViewportPoint(...m.pts[0])); }
    view.div.append(h);
  }
  move(e, at, m) {
    e.preventDefault(); e.stopPropagation(); this.busy = true; this.pane = at.pane; let last = at, far = 0, [x0, y0] = [e.clientX, e.clientY]; const was = this.selected === m.id; this.select(m, at.pane); this.app.marks.close(); this.eatClick();
    const go = (ev) => { far = Math.max(far, Math.hypot(ev.clientX - x0, ev.clientY - y0)); if (far < 4) return; const r = at.view.div.getBoundingClientRect(), [x, y] = at.view.getPagePoint(ev.clientX - r.left, ev.clientY - r.top); moveBy(m, x - last.x, y - last.y); last = { x, y }; this.app.marks.draw(at.view, m.page); };
    const up = () => { removeEventListener('pointermove', go, true); removeEventListener('pointerup', up, true); this.busy = false; if (far >= 4) this.app.marks.changed('Move'); else if (was || !isSolid(m)) this.app.marks.edit(m, at.pane); };
    addEventListener('pointermove', go, true); addEventListener('pointerup', up, true);
  }
  resize(e, h) {
    e.preventDefault(); e.stopPropagation(); this.eatClick(); const m = this.current, pane = this.app.panes().find((p) => p.scroller.contains(e.target)), view = pane.view(m.page), vp = view.viewport, start = structuredClone(m), b = bounds(m); this.busy = true; this.app.marks.close();
    const [ax, ay] = vp.convertToViewportPoint(b[0], b[1]), [bx, by] = vp.convertToViewportPoint(b[2], b[3]), box = [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)], ratio = (box[2] - box[0]) / (box[3] - box[1] || 1);
    const go = (ev) => {
      const r = view.div.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      if (h[0] === 'p') { const i = +h.slice(1), p = view.getPagePoint(x, y); m.pts = m.pts.map((q, j) => (j === i ? (m.kind === 'callout' ? p : straight(m.pts[i ? i - 1 : 1], p, ev.shiftKey)) : q)); if (m.kind === 'measure') m.label = this.measured(m); }
      else {
        const n = [...box]; n[h[1] === 'w' ? 0 : 2] = x; n[h[0] === 'n' ? 1 : 3] = y; if (Math.abs(n[2] - n[0]) < 8 || Math.abs(n[3] - n[1]) < 6 || n[2] < n[0] || n[3] < n[1]) return;
        if (['image', 'stamp', 'text', 'callout'].includes(m.kind) !== ev.shiftKey) { const w = Math.max(n[2] - n[0], (n[3] - n[1]) * ratio), hh = w / ratio; if (h[1] === 'w') n[0] = n[2] - w; else n[2] = n[0] + w; if (h[0] === 'n') n[1] = n[3] - hh; else n[3] = n[1] + hh; } // these keep their proportions; Shift turns that round
        Object.assign(m, structuredClone(start)); fitTo(m, norm([...view.getPagePoint(n[0], n[1]), ...view.getPagePoint(n[2], n[3])])); if (m.size) m.size = Math.max(4, Math.round(start.size * ((n[3] - n[1]) / (box[3] - box[1])) * 2) / 2);
      }
      this.app.marks.draw(view, m.page);
    };
    const up = () => { removeEventListener('pointermove', go, true); removeEventListener('pointerup', up, true); this.busy = false; if (m.size) this.reflow(m); this.app.marks.changed('Resize'); this.app.toolChanged(); };
    addEventListener('pointermove', go, true); addEventListener('pointerup', up, true);
  }
  key(e) { // for the selected markup; says whether the key was used
    const m = this.current, k = e.key.toLowerCase(); if (!m) return false;
    if (k === 'delete' || k === 'backspace') { this.select(null); this.app.marks.remove(m.id); return true; }
    const by = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1] }[k]; if (by) { const s = e.shiftKey ? 10 : 1; moveBy(m, by[0] * s, by[1] * s); this.app.marks.changed('Move'); return true; }
    if (k === 'enter' && (m.kind === 'text' || m.kind === 'callout')) { this.type(this.pane ?? this.app.active, m); return true; }
    return false;
  }

  // --- Typing on the page
  size(text, size, font) { const l = text.split('\n'); return [Math.max(20, ...l.map((s) => textWidth(s, size, font) + 5)), size * (1.2 * l.length + 0.15)]; }
  reflow(m) { const pane = this.pane ?? this.app.active, view = pane.view(m.page), vp = view.viewport, b = bounds(m), [ax, ay] = vp.convertToViewportPoint(b[0], b[1]), [bx, by] = vp.convertToViewportPoint(b[2], b[3]); m.box = this.boxAt(view, Math.min(ax, bx), Math.min(ay, by), ...this.size(m.text, m.size, m.font)); }
  editor(view, { x, y, text, size, font, hex, paper }, done, extra = {}) { // x, y: where the text's box starts, in screen pixels on the page
    const k = view.viewport.scale, t = document.createElement('textarea'), c = fontCss(font); t.className = 'editor'; t.value = text; t.spellcheck = false; t.ariaLabel = 'Text on the page';
    const fit = () => { const [w, h] = this.size(t.value || ' ', size, font); Object.assign(t.style, { width: `${(Math.max(w, 30) + 6) * k}px`, height: `${h * k}px` }); };
    Object.assign(t.style, { left: `${x}px`, top: `${y}px`, font: `${c.style} ${c.weight} ${size * k}px/1.2 ${c.family}`, color: hex, padding: `0 0 0 ${2 * k}px`, background: paper ?? '' });
    let over = false; const end = (keep, next) => { if (over) return; over = true; t.remove(); done(keep ? t.value.replace(/\s+$/, '') : null, next); };
    t.addEventListener('input', fit); t.addEventListener('blur', () => end(true));
    t.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); end(extra.escKeeps ?? true); } else if (e.key === 'Tab') { e.preventDefault(); end(true, true); } else if (e.key === 'Enter' && (extra.oneLine || e.ctrlKey || e.metaKey)) { e.preventDefault(); end(true); } });
    view.div.append(t); fit(); t.focus({ preventScroll: true }); if (extra.selectAll) t.select(); return t;
  }
  type(pane, m, fresh) {
    const view = pane.view(m.page), vp = view.viewport, b = bounds(m), [ax, ay] = vp.convertToViewportPoint(b[0], b[1]), [bx, by] = vp.convertToViewportPoint(b[2], b[3]), was = m.text; this.pane = pane; this.select(null); m.text = ''; this.app.marks.draw(view, m.page);
    this.editor(view, { x: Math.min(ax, bx), y: Math.min(ay, by), text: was, size: m.size, font: m.font, hex: hexOf(m), paper: m.kind === 'callout' ? '#fff' : null }, (text, next) => {
      m.text = text ?? was; if (!m.text.trim()) { this.app.marks.list = this.list.filter((q) => q.id !== m.id); if (!fresh) this.app.marks.changed('Delete'); else this.app.marks.refresh(); return; }
      this.reflow(m); if (!next && this.tool !== 'fill') this.selected = m.id; this.app.marks.changed('Text'); this.app.toolChanged(); if (next && this.tool === 'fill') this.nextField(pane, m);
    });
  }
  // On a printed form: finds the line or box, and types onto it.
  fillAt(at) {
    const { view, pane } = at, seen = this.picture(view), [x, y] = this.px(at), f = seen && fieldAt(seen, x, y), k = view.viewport.scale;
    if (f?.kind === 'box') return this.tick(at, 'check', f);
    const size = f?.height && f.height < 20 ? Math.max(6, f.height * 0.55) : 11, base = f ? f.y1 - 2.4 * k : y + size * 0.35 * k; let left = f && f.x1 - f.x0 < 1e4 ? Math.max(f.x0 + 2 * k, 0) : x;
    if (f) for (let px = x; px > f.x0; px -= 2) { let ink = 0; for (let yy = f.y1 - 3 * k; yy > f.y1 - size * k; yy -= 1) if (seen.dark(Math.round(px * seen.k), Math.round(yy * seen.k))) ink++; if (ink > 2) { left = px + 3 * k; break; } } // after what's already printed on the line
    const m = this.make(at, { kind: 'text', text: '', size, font: 'sans', hex: '#1d2026', opacity: undefined, form: true, box: this.boxAt(view, left - 2 * k, base - size * 0.95 * k, 60, size * 1.35) }); this.list.push(m); this.type(pane, m, true);
  }
  nextField(pane, m) { // Tab: the next line or box to the right, then further down
    const view = pane.view(m.page), seen = this.picture(view); if (!seen) return; const vp = view.viewport, k = vp.scale, b = bounds(m), [ax, ay] = vp.convertToViewportPoint(b[0], b[1]), [bx, by] = vp.convertToViewportPoint(b[2], b[3]), y0 = (ay + by) / 2, now = fieldAt(seen, Math.min(ax, bx) + 4 * k, y0);
    const taken = (f) => this.list.some((q) => q.page === m.page && q.form && (() => { const c = bounds(q), [cx, cy] = vp.convertToViewportPoint((c[0] + c[2]) / 2, (c[1] + c[3]) / 2); return cx > f.x0 - 2 && cx < f.x1 + 2 && Math.abs(cy - f.y1) < 14 * k; })());
    for (let y = y0; y < vp.height - 4; y += 6 * k) for (let x = y === y0 ? (now?.x1 ?? bx) + 8 * k : 20 * k; x < vp.width - 10; x += 10 * k) { const f = fieldAt(seen, x, y); if (f?.kind === 'line' && !(now && Math.abs(f.y1 - now.y1) < 4 && f.x0 < now.x1) && !taken(f)) { const [px, py] = view.getPagePoint(Math.min(x, f.x1 - 4), f.y1 - 5 * k); return this.fillAt({ pane, view, page: m.page, x: px, y: py }); } }
  }
  tick(at, kind, f) {
    const { view } = at, seen = this.picture(view), [x, y] = this.px(at); f ??= seen && fieldAt(seen, x, y); const k = view.viewport.scale, box = f?.kind === 'box' ? f : { x0: x - 6 * k, x1: x + 6 * k, y0: y - 6 * k, y1: y + 6 * k }, w = box.x1 - box.x0, h = box.y1 - box.y0, P = (a, b) => view.getPagePoint(box.x0 + a * w, box.y0 + b * h);
    this.add(this.make(at, { kind: 'ink', form: true, hex: '#1d2026', opacity: undefined, width: Math.max(1, (h / k) * 0.11), paths: kind === 'cross' ? [[P(0.2, 0.2), P(0.8, 0.8)], [P(0.8, 0.2), P(0.2, 0.8)]] : [[P(0.18, 0.52), P(0.4, 0.78), P(0.84, 0.2)]] }), at.pane, true);
  }

  // --- Changing the words that are already there
  async lineAt(at) { const all = lines(await words(this.app.pdf, at.page)); return all.find((l) => at.x > l.x0 - 2 && at.x < l.x1 + 2 && at.y > l.y - l.h * 0.35 && at.y < l.y + l.h * 1.05); }
  async editLine(at) {
    const l = await this.lineAt(at); if (!l) return this.app.toast('No text there. On a scan, drag over the words to replace them', { ms: 3500 });
    const { view } = at, vp = view.viewport, k = vp.scale, a = vp.convertToViewportPoint(l.x0, l.y), b = vp.convertToViewportPoint(l.x1, l.y + l.h), seen = this.picture(view), top = a[1] - l.h * 0.95 * k;
    const c = seen ? colours(seen, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])) : { ink: '#000000', paper: '#ffffff' }, font = this.fontOf(view, l.font);
    this.editor(view, { x: a[0] - 2 * k, y: top, text: l.text, size: l.h, font, hex: c.ink, paper: c.paper }, async (text) => {
      if (text == null || text === l.text) return;
      await this.app.edit('replace', { page: at.page, box: [l.x0 + 0.2, l.y + l.h * 0.12, l.x1 - 0.2, l.y + l.h * 0.5], text, x: l.x0, y: l.y, size: l.h, font, hex: c.ink }, text ? 'Edit text' : 'Delete text');
    }, { oneLine: true, escKeeps: false });
  }
  fontOf(view, name) { let f = {}; try { f = view.pdfPage.commonObjs.get(name) ?? {}; } catch { /* not loaded */ } const n = f.name ?? '', bold = f.bold || f.black || /bold|black|heavy|medi\b|demi/i.test(n), italic = f.italic || /ital|obli/i.test(n), base = f.isMonospace || /mono|cour|consol/i.test(n) ? 'mono' : f.isSerifFont || /times|roman|serif|georgia|garamond|cambria|minion|nimbusrom|^.*\+?cm(r|b|ti|sl)/i.test(n) && !/sans/i.test(n) ? 'serif' : 'sans'; return base + (bold ? '-bold' : '') + (italic ? '-italic' : ''); }
  // Dragged over an area: it's covered in the paper's own colour, and new words go on top. For scans and pictures of text.
  cover(at, box) {
    const { view } = at, vp = view.viewport, k = vp.scale, a = vp.convertToViewportPoint(box[0], box[1]), b = vp.convertToViewportPoint(box[2], box[3]), r = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])], seen = this.picture(view), c = seen ? colours(seen, ...r) : { ink: '#000000', paper: '#ffffff' }, size = Math.max(5, Math.min(60, ((r[3] - r[1]) / k) * 0.74));
    const base = view.getPagePoint(r[0], r[3] - ((r[3] - r[1]) - size * 0.72 * k) / 2);
    this.editor(view, { x: r[0] - 2 * k, y: r[1], text: '', size, font: 'sans', hex: c.ink, paper: c.paper }, (text) => { if (text != null) this.app.edit('replace', { page: at.page, box, text, x: base[0], y: base[1], size, font: 'sans', hex: c.ink, patch: c.paper }, 'Replace text'); }, { oneLine: true, escKeeps: false });
  }

  // --- Measuring
  measured({ mode, pts }) {
    const { per, unit } = this.scale, len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), nice = (v) => v.toLocaleString('en', { maximumFractionDigits: v < 10 ? 2 : 1 });
    if (mode === 'area') return `${nice(Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2) * per * per)} ${unit}²`;
    return `${nice(pts.slice(1).reduce((s, p, i) => s + len(p, pts[i]), 0) * per)} ${unit}`;
  }
  point(at, e) {
    const mode = this.tool; if (this.points && this.points.page !== at.page) this.points = null;
    if (!this.points) { this.points = { page: at.page, at, pts: [] }; this.sketch?.remove(); this.sketch = this.canvas(at.view); }
    const p = straight(this.points.pts.at(-1), [at.x, at.y], e.shiftKey), last = this.points.pts.at(-1); if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 1) return; this.points.pts.push(p); this.trace(p);
    if ((mode === 'distance' || mode === 'calibrate') && this.points.pts.length === 2) this.finish();
  }
  trace(to) { const { pts, at } = this.points, all = [...pts, to]; if (all.length < 2) return; this.sketch.replaceChildren(); const m = { kind: 'measure', mode: this.tool === 'area' && all.length > 2 ? 'area' : 'line', pts: all, width: 1.2 }; m.label = this.measured({ mode: m.mode, pts: all }); drawShape(m, at.view.viewport, '#2f6fed', this.sketch); }
  async finish() {
    const { pts, at } = this.points, mode = this.tool; this.points = null; this.sketch.remove(); if (pts.length < (mode === 'area' ? 3 : 2)) return;
    if (mode === 'calibrate') { this.pick(null); const v = await this.app.form('How long is that in reality?', [{ name: 'length', label: 'Length', type: 'number', value: 1, step: 'any' }, { name: 'unit', label: 'Unit', type: 'select', options: { cm: 'cm', mm: 'mm', m: 'm', in: 'inches', ft: 'feet' } }], 'Set scale'); if (v && +v.length > 0) { this.scale = { per: +v.length / Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]), unit: v.unit }; set(`scale:${this.app.key}`, this.scale); this.app.toast('Scale set. New measurements use it', { ms: 2500 }); } return; }
    const m = this.make(at, { kind: 'measure', mode: mode === 'area' ? 'area' : 'distance', pts, width: 1.2, hex: '#2f6fed', opacity: undefined }); m.label = this.measured(m); this.add(m, at.pane, true);
  }

  // --- Before you click: what the tool would take
  hover(e) {
    if (this.points) { const at = this.at(e); if (at?.page === this.points.page) this.trace(straight(this.points.pts.at(-1), [at.x, at.y], e.shiftKey)); return; }
    if (this.busy || !['edit', 'fill', 'check', 'cross'].includes(this.tool)) return; cancelAnimationFrame(this.due);
    this.due = requestAnimationFrame(async () => {
      const at = this.at(e); if (!at || document.querySelector('.editor')) return this.guide(null); const { view } = at, k = view.viewport.scale;
      if (this.tool === 'edit') { const l = await this.lineAt(at); if (!l) return this.guide(null); const a = view.viewport.convertToViewportPoint(l.x0, l.y - l.h * 0.25), b = view.viewport.convertToViewportPoint(l.x1, l.y + l.h * 0.95); return this.guide(view, norm([...a, ...b])); }
      const seen = this.picture(view), f = seen && fieldAt(seen, ...this.px(at)); if (!f || (f.kind === 'line') === (this.tool !== 'fill')) return this.guide(null); this.guide(view, f.kind === 'box' ? [f.x0, f.y0, f.x1, f.y1] : [f.x0, f.y1 - Math.min(16, f.height || 14) * k, f.x1, f.y1]);
    });
  }
  guide(view, r) { this.hint?.remove(); this.hint = null; if (!view) return; const d = (this.hint = document.createElement('div')); d.className = 'guide'; Object.assign(d.style, { left: `${r[0] - 2}px`, top: `${r[1] - 1}px`, width: `${r[2] - r[0] + 4}px`, height: `${r[3] - r[1] + 2}px` }); view.div.append(d); }
}
const lighter = (hex) => `#${[1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * 0.22).toString(16).padStart(2, '0')).join('')}`;
function straight(from, to, on) { if (!on || !from) return to; const a = Math.round(Math.atan2(to[1] - from[1], to[0] - from[0]) / (Math.PI / 4)) * (Math.PI / 4), d = Math.hypot(to[0] - from[0], to[1] - from[1]); return [from[0] + d * Math.cos(a), from[1] + d * Math.sin(a)]; }
function thin(p, slack) { // fewer points, same line (Douglas-Peucker)
  if (p.length < 3) return p; const [a, b] = [p[0], p.at(-1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = l ? Math.abs((b[0] - a[0]) * (a[1] - p[i][1]) - (a[0] - p[i][0]) * (b[1] - a[1])) / l : Math.hypot(p[i][0] - a[0], p[i][1] - a[1]); if (d > far) { far = d; at = i; } }
  return far > slack ? [...thin(p.slice(0, at + 1), slack).slice(0, -1), ...thin(p.slice(at), slack)] : [a, b];
}
