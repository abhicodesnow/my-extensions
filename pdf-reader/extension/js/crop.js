// Trims white margins by narrowing each page's own box. Everything built on the page (text, links, search) follows by itself.
// A shared trim (separate for left and right pages) keeps pages the same width; before a page is drawn it is checked, and
// widened if something on it would be cut.
const PAD = 7; // points left around the content
let on = false, shared = null, full = new Map(), own = new Map(), loaded = new Map();
export const isOn = () => on;
const uncut = new WeakMap();
// Something made with the page as it really is, trimmed on screen or not.
export function whole(page, make) { const v = page._pageInfo.view; page._pageInfo.view = uncut.get(page) ?? v; try { return make(); } finally { page._pageInfo.view = v; } }

export function install(pdf) {
  on = false; shared = null; full = new Map(); own = new Map(); loaded = new Map();
  const original = pdf.getPage.bind(pdf);
  pdf.getPage = async (n) => { const page = await original(n); if (!full.has(n)) full.set(n, [...page.view]); if (!uncut.has(page)) uncut.set(page, full.get(n)); loaded.set(n, page); apply(n); return page; };
}
// Trims are kept as distances from the page's edges: [left, bottom, right, top].
function apply(n) {
  const page = loaded.get(n), [x0, y0, x1, y1] = full.get(n);
  let trim = [0, 0, 0, 0];
  if (on && shared) { trim = shared[n % 2]; const o = own.get(n); if (o) trim = trim.map((v, i) => Math.min(v, o[i])); }
  const view = [x0 + trim[0], y0 + trim[1], x1 - trim[2], y1 - trim[3]];
  if (view[2] - view[0] < 60 || view[3] - view[1] < 60) return false;
  if (view.every((v, i) => Math.abs(v - page.view[i]) < 0.5)) return false;
  page._pageInfo.view = view; page.imageCoordinates = null;
  return true;
}

// Finds where the content is by drawing the page tiny and looking for anything unlike its background.
async function measure(pdf, n) {
  if (own.has(n)) return own.get(n);
  const page = await pdf.getPage(n), [x0, y0, x1, y1] = full.get(n), W = x1 - x0, H = y1 - y0;
  const view = page._pageInfo.view; page._pageInfo.view = full.get(n);
  const viewport = page.getViewport({ scale: 220 / W, rotation: 0 }); page._pageInfo.view = view;
  const canvas = new OffscreenCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height)), ctx = canvas.getContext('2d', { willReadFrequently: true });
  await page.render({ canvas: null, canvasContext: ctx, viewport }).promise;
  const w = canvas.width, h = canvas.height, d = ctx.getImageData(0, 0, w, h).data, corner = (w + 1) * 2 * 4, bg = [d[corner], d[corner + 1], d[corner + 2]];
  const cols = new Uint16Array(w), rows = new Uint16Array(h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60) { cols[x]++; rows[y]++; }
  const first = (a) => a.findIndex((c) => c > 1), last = (a) => a.length - 1 - [...a].reverse().findIndex((c) => c > 1);
  const box = first(cols) < 0 ? null : [first(cols) / w * W, (h - 1 - last(rows)) / h * H, (w - 1 - last(cols)) / w * W, first(rows) / h * H].map((v) => Math.max(0, v - PAD));
  own.set(n, box ?? [W, H, W, H]); // an empty page gives way to the others
  return own.get(n);
}

export async function set(pdf, value) {
  if (value && !shared) {
    const total = pdf.numPages, trims = { 0: [], 1: [] };
    const picks = [...new Set(Array.from({ length: Math.min(total, 12) }, (_, i) => 1 + Math.round(i * (total - 1) / Math.max(1, Math.min(total, 12) - 1))))];
    for (const n of picks) { const t = await measure(pdf, n); const [x0, , x1] = full.get(n); if (t[0] + t[2] < x1 - x0) trims[n % 2].push(t); }
    if (!trims[0].length) trims[0] = trims[1]; if (!trims[1].length) trims[1] = trims[0];
    // A page or two with something wide shouldn't stop the rest: take the trim that suits three quarters of the pages.
    const common = (list) => [0, 1, 2, 3].map((i) => { const v = list.map((t) => t[i]).sort((a, b) => a - b); return v[Math.floor(v.length / 4)] ?? 0; });
    const odd = common(trims[1]), even = common(trims[0]);
    for (const [a, b] of [[odd, even]]) { // same width and height for left and right pages
      const wide = Math.min(a[0] + a[2], b[0] + b[2]), tall = Math.min(a[1] + a[3], b[1] + b[3]);
      for (const t of [a, b]) { t[2] -= t[0] + t[2] - wide; if (t[2] < 0) { t[0] += t[2]; t[2] = 0; } t[1] -= t[1] + t[3] - tall; if (t[1] < 0) { t[3] += t[1]; t[1] = 0; } }
    }
    shared = { 0: even, 1: odd };
  }
  on = value;
  for (const n of loaded.keys()) apply(n);
  const [x0, , x1] = full.get(1);
  return value ? 1 - (shared[1][0] + shared[1][2]) / (x1 - x0) : 1; // the share of the width that's left
}

// Before a page is first drawn: make sure the shared trim cuts nothing on it.
export function guard(pane) {
  for (let n = 1; n <= pane.viewer.pagesCount; n++) {
    const view = pane.view(n), draw = view.draw.bind(view);
    let pending = null;
    view.draw = () => {
      if (!on || own.has(n) || !view.pdfPage) return draw();
      return (pending ??= measure(pane.pdf, n).catch(() => own.set(n, [0, 0, 0, 0])).then(() => { if (apply(n)) { const spot = pane.hold ?? pane.spot(); view.setPdfPage(view.pdfPage); pane.settle(spot); } return draw(); }).finally(() => (pending = null)));
    };
  }
}
