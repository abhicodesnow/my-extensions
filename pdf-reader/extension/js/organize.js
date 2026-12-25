// Pages as small pictures: as a grid that fills the window, and as a strip in the left panel. Pick, drag, turn, copy, delete, insert.
export function parseRange(text, total) { // "1-3, 7, 10-" to page numbers; null if it makes no sense
  const out = []; for (const part of text.split(/[,;\s]+(?![-–])/).filter(Boolean)) { const m = part.match(/^(\d*)\s*(?:([-–])\s*(\d*))?$/); if (!m || (!m[1] && !m[3])) return null; let a = +(m[1] || 1), b = m[2] ? +(m[3] || total) : a; if (a < 1 || b < 1 || a > total || b > total) return null; for (let i = a; a <= b ? i <= b : i >= b; i += a <= b ? 1 : -1) out.push(i); }
  return out.length ? out : null;
}
export function rangeText(pages) { const s = [...pages].sort((a, b) => a - b), out = []; for (let i = 0; i < s.length; i++) { let j = i; while (s[j + 1] === s[j] + 1) j++; out.push(j > i ? `${s[i]}-${s[j]}` : `${s[i]}`); i = j; } return out.join(', '); }

export class Thumbs {
  constructor(app, host, { width, onOpen, onPick = () => {} }) {
    Object.assign(this, { app, host, width, onOpen, onPick, picked: new Set(), last: 0, made: new Map(), queue: [], cards: [] });
    host.classList.add('thumbs'); host.tabIndex = 0; this.see = new IntersectionObserver((list) => { for (const e of list) { const n = +e.target.dataset.n; if (e.isIntersecting) { if (!this.queue.includes(n)) this.queue.push(n); } else this.queue = this.queue.filter((q) => q !== n); } this.work(); }, { root: host, rootMargin: '300px' });
    host.addEventListener('pointerdown', (e) => this.press(e)); host.addEventListener('keydown', (e) => this.key(e));
    host.addEventListener('dragover', (e) => { if (!e.dataTransfer.types.includes('Files')) return; e.preventDefault(); e.stopPropagation(); this.mark(this.slot(e.clientX, e.clientY)); });
    host.addEventListener('dragleave', (e) => { if (!host.contains(e.relatedTarget)) this.mark(null); });
    host.addEventListener('drop', (e) => { const files = [...e.dataTransfer.files]; if (!files.length) return; e.preventDefault(); e.stopPropagation(); document.body.classList.remove('dropping'); const at = this.slot(e.clientX, e.clientY); this.mark(null); app.insertFiles(files, at); });
  }
  // Called whenever the document changes. `map` says which old page each page was, so pictures already made can move along.
  show(map) {
    const pdf = this.app.pdf; if (!pdf || !this.host.offsetParent) { this.stale = true; if (map === undefined || !pdf) this.made.clear(); return; }
    const old = this.made; this.made = new Map(); if (map && !this.stale) map.forEach((from, i) => { const c = old.get(from); if (c) { const k = document.createElement('canvas'); k.width = c.width; k.height = c.height; k.getContext('2d').drawImage(c, 0, 0); k.old = true; this.made.set(i + 1, k); } });
    this.stale = false; const top = this.host.scrollTop; this.see.disconnect(); this.queue = [];
    this.cards = Array.from({ length: pdf.numPages }, (_, i) => { const n = i + 1, b = document.createElement('button'), s = document.createElement('span'), l = document.createElement('small'); b.className = 'thumb'; b.dataset.n = n; b.ariaLabel = `Page ${n}`; l.textContent = n; s.className = 'sheetlet'; s.style.width = `${this.width}px`; s.style.height = `${this.width * 1.3}px`; const c = this.made.get(n); if (c) { s.append(c); s.style.height = ''; } b.append(s, l); return b; });
    const had = this.host.contains(document.activeElement); this.host.replaceChildren(...this.cards); this.host.scrollTop = top; if (had) this.host.focus({ preventScroll: true }); for (const c of this.cards) this.see.observe(c); this.pick([...this.picked].filter((n) => n <= pdf.numPages)); this.here(this.app.active?.viewer.currentPageNumber);
  }
  async work() {
    if (this.working) return; this.working = true;
    try { while (this.queue.length) { const n = this.queue.shift(), pdf = this.app.pdf, c = this.made.get(n); if (!pdf || n > pdf.numPages || (c && !c.old)) continue;
      const page = await pdf.getPage(n), v = page.getViewport({ scale: 1 }), box = Math.min(this.width / v.width, (this.width * 1.42) / v.height), canvas = document.createElement('canvas'), vp = page.getViewport({ scale: box * Math.min(2, devicePixelRatio * 1.25) }); canvas.width = Math.round(vp.width); canvas.height = Math.round(vp.height); canvas.style.width = `${v.width * box}px`;
      await page.render({ canvas, viewport: vp }).promise; if (pdf !== this.app.pdf) continue; this.made.set(n, canvas); const s = this.cards[n - 1]?.firstChild; if (s) { s.replaceChildren(canvas); s.style.height = ''; } } } catch { /* the document changed under it */ } finally { this.working = false; if (this.queue.length) this.work(); }
  }
  pick(list) { this.picked = new Set(list); for (const c of this.cards) c.ariaPressed = this.picked.has(+c.dataset.n); this.onPick([...this.picked].sort((a, b) => a - b)); }
  here(n) { for (const c of this.cards) c.classList.toggle('here', +c.dataset.n === n); }
  get pages() { return [...this.picked].sort((a, b) => a - b); }

  slot(x, y) { // the gap nearest to the pointer: 0 is before page 1
    let best = null; for (const c of this.cards) { const r = c.getBoundingClientRect(), dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom), d = Math.hypot(dx, dy * 2); if (!best || d < best.d) best = { d, n: +c.dataset.n, after: this.host.classList.contains('strip') ? y > r.top + r.height / 2 : x > r.left + r.width / 2 }; }
    return best ? best.n - (best.after ? 0 : 1) : 0;
  }
  mark(at) { for (const c of this.cards) { c.classList.toggle('before', at === 0 && c.dataset.n === '1'); c.classList.toggle('after', at > 0 && +c.dataset.n === at); } }
  press(e) {
    const card = e.target.closest('.thumb'); if (e.button) return; if (!card) { if (e.target === this.host && e.offsetX < this.host.clientWidth) this.pick([]); return; }
    const n = +card.dataset.n, [x0, y0] = [e.clientX, e.clientY]; let ghost = null, at = null, scrolling = 0;
    const move = (m) => {
      if (!ghost && Math.hypot(m.clientX - x0, m.clientY - y0) < 7) return;
      if (!ghost) { if (!this.picked.has(n)) this.pick([n]); ghost = document.createElement('div'); ghost.className = 'ghost'; const c = card.querySelector('canvas'); if (c) { const k = document.createElement('canvas'); k.width = c.width; k.height = c.height; k.getContext('2d').drawImage(c, 0, 0); ghost.append(k); } if (this.picked.size > 1) { const b = document.createElement('b'); b.textContent = this.picked.size; ghost.append(b); } document.body.append(ghost); this.host.classList.add('dragging'); }
      ghost.style.translate = `${m.clientX + 10}px ${m.clientY + 10}px`; this.mark((at = this.slot(m.clientX, m.clientY)));
      const r = this.host.getBoundingClientRect(); scrolling = m.clientY < r.top + 50 ? -14 : m.clientY > r.bottom - 50 ? 14 : 0;
    };
    const roll = setInterval(() => scrolling && this.host.scrollBy(0, scrolling), 16);
    const up = (u) => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); clearInterval(roll); ghost?.remove(); this.host.classList.remove('dragging'); this.mark(null);
      if (ghost) { if (at !== null && u.type === 'pointerup') this.move(at); return; }
      if (e.shiftKey && this.last) { const [a, b] = [Math.min(this.last, n), Math.max(this.last, n)]; this.pick(Array.from({ length: b - a + 1 }, (_, i) => a + i)); }
      else if (e.ctrlKey || e.metaKey) { const s = new Set(this.picked); s.has(n) ? s.delete(n) : s.add(n); this.pick(s); this.last = n; } else { this.pick([n]); this.last = n; this.onOpen?.(n, false); }
      card.focus();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  }
  key(e) {
    const k = e.key.toLowerCase(), n = +(document.activeElement?.dataset.n ?? 0), mod = e.ctrlKey || e.metaKey, done = () => { e.preventDefault(); e.stopPropagation(); };
    if (k === 'delete' || k === 'backspace') { done(); this.remove(); } else if (mod && k === 'a') { done(); this.pick(this.cards.map((c) => +c.dataset.n)); } else if (mod && k === 'd') { done(); this.copy(); } else if (!mod && k === 'r') { done(); this.turn(e.shiftKey ? -90 : 90); } else if (k === 'enter' && n) { done(); this.onOpen?.(n, true); }
    else if (/^arrow/.test(k) && n) { done(); const cols = this.cards.findIndex((c) => c.offsetTop > this.cards[0].offsetTop), to = n + { arrowleft: -1, arrowright: 1, arrowup: -(cols < 1 ? 1 : cols), arrowdown: cols < 1 ? 1 : cols }[k], c = this.cards[to - 1]; if (c) { c.focus(); this.pick([to]); this.last = to; } }
  }

  // --- Changes. Every one is a step you can undo.
  async order(list, label, pickAfter) { await this.app.edit('arrange', { order: list }, label); if (pickAfter) this.pick(pickAfter); }
  get all() { return Array.from({ length: this.app.pdf.numPages }, (_, i) => ({ page: i + 1 })); }
  move(at) { const mine = this.pages, before = this.all.filter((p) => p.page <= at && !this.picked.has(p.page)), after = this.all.filter((p) => p.page > at && !this.picked.has(p.page)), list = [...before, ...mine.map((page) => ({ page })), ...after]; if (list.every((p, i) => p.page === i + 1)) return; return this.order(list, mine.length > 1 ? `Move ${mine.length} pages` : 'Move page', mine.map((_, i) => before.length + i + 1)); }
  turn(by) { if (!this.need()) return; const p = this.pages; return this.order(this.all.map((o) => (this.picked.has(o.page) ? { ...o, turn: by } : o)), 'Rotate', p); }
  copy() { if (!this.need()) return; const mine = this.pages, end = mine.at(-1), list = [...this.all.slice(0, end), ...mine.map((page) => ({ page })), ...this.all.slice(end)]; return this.order(list, 'Duplicate', mine.map((_, i) => end + i + 1)); }
  remove() { if (!this.need()) return; const mine = this.pages, list = this.all.filter((o) => !this.picked.has(o.page)); if (!list.length) return this.app.toast('A PDF needs at least one page'); return this.order(list, mine.length > 1 ? `Delete ${mine.length} pages` : 'Delete page', []); }
  need() { if (this.picked.size) return true; this.app.toast('Pick some pages first', { ms: 1800 }); return false; }
}
