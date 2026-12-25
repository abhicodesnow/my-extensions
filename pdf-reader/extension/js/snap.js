// Hold S and drag a box: the area is drawn fresh from the PDF at print sharpness and copied as a picture. Its text can be copied
// too: the PDF's own words where there are any, otherwise read from the picture on this computer (OCR).
import { words } from './text.js';

export class Snap {
  constructor(app) {
    this.app = app; this.box = document.getElementById('snapbox');
    addEventListener('keydown', (e) => { if (e.key.toLowerCase() === 's' && !e.repeat && app.plain(e)) this.ready(true); });
    addEventListener('keyup', (e) => { if (e.key.toLowerCase() === 's' && !this.sticky) this.ready(false); });
    addEventListener('blur', () => this.ready(false));
    addEventListener('pointerdown', (e) => { if (!document.body.classList.contains('snapping') || e.button) return; const pane = app.panes().find((p) => p.scroller.contains(e.target)); if (pane) { e.preventDefault(); e.stopPropagation(); this.drag(e, pane); } }, true);
  }
  ready(on, sticky = false) { this.sticky = on && sticky; document.body.classList.toggle('snapping', on); }
  drag(e, pane) {
    const x0 = e.clientX, y0 = e.clientY, start = pane.pointAt(x0, y0); if (!start) return;
    const page = start.view.div.getBoundingClientRect(), inside = (v, a, b) => Math.max(a, Math.min(b, v));
    let r = null;
    const move = (m) => { const x = inside(m.clientX, page.left, page.right), y = inside(m.clientY, page.top, page.bottom); r = { x: Math.min(x0, x), y: Math.min(y0, y), w: Math.abs(x - x0), h: Math.abs(y - y0) }; this.box.hidden = false; Object.assign(this.box.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` }); };
    const up = () => { removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); this.box.hidden = true; if (this.sticky) this.ready(false); if (r?.w > 6 && r.h > 6) this.take(pane, start.page, { x: (r.x - page.left) / page.width, y: (r.y - page.top) / page.height, w: r.w / page.width, h: r.h / page.height }); };
    addEventListener('pointermove', move, true); addEventListener('pointerup', up, true);
  }
  async take(pane, n, f) {
    const page = await this.app.pdf.getPage(n), base = page.getViewport({ scale: 1 }), w = f.w * base.width, h = f.h * base.height;
    const scale = Math.min(300 / 72, 6000 / w, 6000 / h), canvas = document.createElement('canvas'); // 300 dots per inch, as for print
    canvas.width = Math.max(1, Math.round(w * scale)); canvas.height = Math.max(1, Math.round(h * scale));
    const drawn = page.render({ canvas, viewport: page.getViewport({ scale, offsetX: -f.x * base.width * scale, offsetY: -f.y * base.height * scale }) }).promise.then(() => new Promise((ok) => canvas.toBlob(ok, 'image/png')));
    let copied = true;
    try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': drawn })]); } catch { copied = false; }
    const png = await drawn; this.last = { canvas, png };
    const [ax, ay] = base.convertToPdfPoint(f.x * base.width, f.y * base.height), [bx, by] = base.convertToPdfPoint((f.x + f.w) * base.width, (f.y + f.h) * base.height);
    const area = [Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by)];
    this.app.toast(copied ? `Copied as a picture (${canvas.width} × ${canvas.height})` : 'Couldn’t reach the clipboard', { picture: canvas, ms: 9000, actions: [
      ['Copy its text', () => this.text(n, area, canvas)], ['Save picture', () => this.app.save(png, `${this.app.name()} p${n}.png`)] ] });
  }
  async text(n, [x0, y0, x1, y1], canvas) {
    const inside = (await words(this.app.pdf, n)).filter((i) => i.str.trim() && i.x + i.w / 2 > x0 && i.x + i.w / 2 < x1 && i.y + i.h / 2 > y0 && i.y + i.h / 2 < y1);
    let text = '', from = 'From the PDF', last = null;
    for (const i of inside) { if (last) text += Math.abs(i.y - last.y) > i.h * 0.6 ? '\n' : i.x - last.x - last.w > i.h * 0.15 ? ' ' : ''; text += i.str; last = i; }
    if (!text.trim()) { this.app.toast('Reading the picture…', { ms: 60000 }); from = 'Read from the picture'; try { text = await ocr(canvas); } catch (e) { console.error(e); this.app.toast('Couldn’t read it'); return ''; } }
    text = text.trim().replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n');
    if (text) await navigator.clipboard.writeText(text).catch(() => {});
    this.app.toast(text ? `Text copied · ${from}` : 'No text found there', { detail: text.slice(0, 220), ms: 6000 });
    return text;
  }
}

// The same engine as Snip Text, loaded the first time it's needed. Nothing leaves the computer.
let engine = null;
export function reader() {
  engine ??= (async () => {
    await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'ocr/tesseract.min.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
    const at = (f) => chrome.runtime.getURL(`ocr/${f}`), worker = await Tesseract.createWorker('eng', 1, { workerPath: at('worker.min.js'), corePath: at('tesseract-core-simd-lstm.wasm.js'), langPath: at(''), workerBlobURL: false, cacheMethod: 'none' });
    await worker.setParameters({ tessedit_pageseg_mode: '3', user_defined_dpi: '300' });
    return worker;
  })();
  engine.catch(() => (engine = null)); return engine;
}
export async function ocr(canvas) {
  // A little white around it: letters touching the edge are misread.
  const framed = document.createElement('canvas'); framed.width = canvas.width + 60; framed.height = canvas.height + 60;
  const ctx = framed.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, framed.width, framed.height); ctx.drawImage(canvas, 30, 30);
  return (await (await reader()).recognize(framed)).data.text;
}
