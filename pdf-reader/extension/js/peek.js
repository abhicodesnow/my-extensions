// Point at a reference (Fig. 3, [12], Eq. 4) to see it in a small card, without losing your place.
import { columnsOf } from './columns.js';
import { words } from './text.js';
import { protect } from './theme.js';

export class Peek {
  constructor(app) {
    this.app = app;
    this.el = document.getElementById('peek'); this.body = this.el.querySelector('.body'); this.head = this.el.querySelector('header');
    this.el.addEventListener('pointerenter', () => clearTimeout(this.timer));
    this.el.addEventListener('pointerleave', () => this.later());
    this.head.addEventListener('click', () => { const { pane, spot } = this; this.close(); this.app.leave(pane); pane.goTo(spot, 20); });
  }
  watch(pane) {
    pane.scroller.addEventListener('pointerover', (e) => {
      const a = e.target.closest?.('.annotationLayer a'); if (!a || a === this.link) return;
      const dest = destOf(a); if (!dest) return;
      clearTimeout(this.timer); this.timer = setTimeout(() => this.open(pane, a, dest), 220);
    });
    pane.scroller.addEventListener('pointerout', (e) => { if (e.target.closest?.('.annotationLayer a')) this.later(); });
    pane.scroller.addEventListener('scroll', () => this.close(), { passive: true });
  }
  later() { clearTimeout(this.timer); this.timer = setTimeout(() => this.close(), 200); }
  close() { clearTimeout(this.timer); this.link = null; this.job?.cancel(); this.el.hidden = true; }

  async open(pane, a, dest) {
    this.link = a;
    const { pdf, theme } = this.app, spot = await place(pdf, dest);
    if (!spot || this.link !== a) return;
    Object.assign(this, { pane, spot });
    // Show one column if the target sits in one, so the text is a readable size.
    const page = await pdf.getPage(spot.page), [vx0, , vx1] = page.view, cols = await columnsOf(pdf, spot.page).catch(() => []);
    const col = cols.length > 1 ? spot.left != null && cols.find((c) => spot.left < c.x1 + 5) : cols[0];
    const box = this.el.getBoundingClientRect(), W = 500, from = col ? col.x0 - 8 : vx0, to = col ? col.x1 + 8 : vx1, scale = W / (to - from);
    const viewport = page.getViewport({ scale: scale * devicePixelRatio }), canvas = document.createElement('canvas'), holder = document.createElement('div');
    canvas.width = viewport.width; canvas.height = viewport.height;
    holder.className = 'sheet'; Object.assign(holder.style, { width: `${viewport.width / devicePixelRatio}px`, height: `${viewport.height / devicePixelRatio}px` }); holder.append(canvas);
    this.job?.cancel(); this.job = page.render({ canvas, viewport, recordImages: true });
    try { await this.job.promise; } catch { return; }
    if (this.link !== a) return;
    protect(canvas, holder, page.imageCoordinates, theme());
    this.body.replaceChildren(holder); this.head.querySelector('span').textContent = `Page ${spot.page}`;
    const r = a.getBoundingClientRect(), up = r.top > innerHeight - r.bottom && r.bottom + 330 > innerHeight;
    this.el.hidden = false;
    Object.assign(this.el.style, { left: `${Math.max(10, Math.min(innerWidth - W - 24, r.left - 60))}px`, top: up ? 'auto' : `${r.bottom + 8}px`, bottom: up ? `${innerHeight - r.top + 8}px` : 'auto' });
    let y = spot.top == null ? 0 : viewport.convertToViewportPoint(0, spot.top)[1] / devicePixelRatio - 10;
    // Links to a figure often lead to its caption, with the figure itself above: then show what's above.
    const first = spot.top != null && (await words(pdf, spot.page)).filter((i) => i.level && i.str.trim() && i.y < spot.top + 4 && i.y > spot.top - 40 && (!col || (i.x > col.x0 - 20 && i.x < col.x1))).sort((a, b) => b.y - a.y || a.x - b.x)[0];
    const figure = first && /^fig(ure|\.)?\b/i.test(first.str.trim());
    this.body.style.height = figure ? '' : '290px'; this.body.classList.toggle('tall', figure);
    if (figure) y += 60 - this.body.clientHeight;
    this.body.scrollTo(col ? (col.x0 - 8 - vx0) * scale : 0, y);
  }
}
// PDF.js writes the target into the link's address: a name, or a list saying page and place.
function destOf(a) {
  const hash = a.getAttribute('href')?.split('#')[1]; if (!hash || !/^(#|.*viewer\.html)/.test(a.getAttribute('href'))) return null;
  const text = unescape(hash); if (/^(page|nameddest)=/.test(text)) return null;
  try { const d = JSON.parse(text); return Array.isArray(d) ? d : text; } catch { return text; }
}
export async function place(pdf, dest) {
  if (typeof dest === 'string') dest = await pdf.getDestination(dest);
  if (!Array.isArray(dest)) return null;
  const [ref, kind, ...a] = dest, page = (typeof ref === 'object' && ref ? await pdf.getPageIndex(ref).catch(() => -1) : ref) + 1;
  if (!(page > 0)) return null;
  const name = kind?.name;
  return { page, left: name === 'XYZ' || name === 'FitR' || name === 'FitV' ? a[0] : null, top: name === 'XYZ' ? a[1] : name === 'FitR' ? a[3] : name === 'FitH' || name === 'FitBH' ? a[0] : null };
}
