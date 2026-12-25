// Turning pages into other things: pictures, plain text, Markdown, tables; and reading scans.
import { words } from './text.js';
import { whole } from './crop.js';
import { reader as ocrReader } from './snap.js';

// Rows of words as you'd see them, each split into cells where there's a wide gap.
function rows(items) {
  const flat = items.filter((i) => i.str.trim() && i.level).sort((a, b) => b.y - a.y || a.x - b.x), out = [];
  for (const i of flat) { const r = out.find((q) => Math.abs(q.y - i.y) < Math.max(2, i.h * 0.45)); if (r) r.items.push(i); else out.push({ y: i.y, h: i.h, items: [i] }); }
  return out.sort((a, b) => b.y - a.y).map((r) => {
    const cells = []; for (const i of r.items.sort((a, b) => a.x - b.x)) { const c = cells.at(-1), gap = c ? i.x - c.x1 : 0; if (c && gap < i.h * 0.95) { c.text += (gap > i.h * 0.12 && !/\s$/.test(c.text) ? ' ' : '') + i.str; c.x1 = Math.max(c.x1, i.x + i.w); } else cells.push({ text: i.str, x0: i.x, x1: i.x + i.w }); }
    return { y: r.y, h: r.h, cells: cells.map((c) => ({ ...c, text: c.text.replace(/\s+/g, ' ').trim() })) };
  });
}
// Three or more rows in a row whose cells stand under each other.
export function tablesOf(items) {
  const all = rows(items), out = []; let run = [];
  const close = () => {
    if (run.length >= 3) {
      const spans = []; for (const c of run.flatMap((r) => r.cells).sort((a, b) => a.x1 - a.x0 - (b.x1 - b.x0))) { const hit = spans.filter((s) => c.x0 < s.x1 && c.x1 > s.x0); if (!hit.length) spans.push({ x0: c.x0, x1: c.x1, n: 1 }); else if (hit.length === 1) { hit[0].x0 = Math.min(hit[0].x0, c.x0); hit[0].x1 = Math.max(hit[0].x1, c.x1); hit[0].n++; } }
      const cols = spans.filter((s) => s.n >= Math.max(2, run.length * 0.3)).sort((a, b) => a.x0 - b.x0);
      const grid = run.map((r) => { const line = cols.map(() => ''); for (const c of r.cells) { let best = 0, far = 1e9; cols.forEach((s, i) => { const d = Math.max(s.x0 - c.x1, c.x0 - s.x1, 0) || Math.abs((s.x0 + s.x1) / 2 - (c.x0 + c.x1) / 2) / 1e4; if (d < far) { far = d; best = i; } }); line[best] = `${line[best]} ${c.text}`.trim(); } return line; });
      const short = grid.flat().filter(Boolean), words_ = short.reduce((n, s) => n + s.split(' ').length, 0) / Math.max(1, short.length); // two columns of prose aren't a table
      if (cols.length >= 2 && words_ < 5) out.push({ grid, top: run[0].y + run[0].h, bottom: run.at(-1).y });
    } run = [];
  };
  for (const r of all) { const p = run.at(-1); if (r.cells.length >= 2 && (!p || p.y - r.y < Math.max(p.h, r.h) * 3.2)) run.push(r); else { close(); if (r.cells.length >= 2) run.push(r); } } close(); return out;
}
export const csv = (grid) => grid.map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : /^[=+\-@]/.test(c) && !/^[-+]?[\d.,]+%?$/.test(c) ? `'${c}` : c)).join(',')).join('\r\n'); // a cell starting with = would run as a formula in a spreadsheet
const mdTable = (g) => [g[0], g[0].map(() => '---'), ...g.slice(1)].map((r) => `| ${r.map((c) => c.replace(/\|/g, '\\|') || ' ').join(' | ')} |`).join('\n');

// Paragraphs in reading order; the PDF's own order of words follows the columns.
export async function pageText(pdf, n, md = false, body = 0) {
  const items = await words(pdf, n), tables = md ? tablesOf(items) : [], out = []; let last = null, para = '', big = 0; const flush = () => { const t = para.replace(/\s+/g, ' ').trim(); if (t) out.push(md && body && big > body * 1.18 && t.length < 160 ? `${big > body * 1.6 ? '#' : '##'} ${t}` : t); para = ''; big = 0; }, done = new Set();
  for (const i of items) {
    const t = tables.find((q) => i.y <= q.top && i.y >= q.bottom - 1); if (t) { flush(); if (!done.has(t)) { done.add(t); out.push(mdTable(t.grid)); } last = null; continue; }
    if (!i.str.trim()) { if (para && i.str) para += ' '; continue; }
    if (last) { const down = last.y - i.y; if (Math.abs(down) > i.h * 0.5) { if (down < 0 || down > i.h * 1.75 || Math.abs(i.h - last.h) > 1.2) flush(); else para = /\p{Ll}-$/u.test(para) && /^\p{Ll}/u.test(i.str) ? para.slice(0, -1) : `${para} `; } else if (i.x - last.x - last.w > i.h * 0.15) para += ' '; }
    para += i.str; big = Math.max(big, i.h); last = i;
  } flush(); return out.join('\n\n');
}
export async function bodySize(pdf) { const n = new Map(); for (let p = 1; p <= Math.min(12, pdf.numPages); p++) for (const i of await words(pdf, p)) n.set(Math.round(i.h * 2) / 2, (n.get(Math.round(i.h * 2) / 2) ?? 0) + i.str.length); return [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0; }

export async function pagePicture(pdf, n, type = 'image/png', dpi = 300) {
  const page = await pdf.getPage(n), b = whole(page, () => page.getViewport({ scale: 1 })), scale = Math.min(dpi / 72, 12000 / b.width, 12000 / b.height), viewport = whole(page, () => page.getViewport({ scale })), canvas = document.createElement('canvas'); canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
  await page.render({ canvas, viewport, background: '#fff' }).promise; return { canvas, scale, blob: await new Promise((ok) => canvas.toBlob(ok, type, 0.92)) };
}
// Words read from a scanned page, with their places in points from the bottom left of the page as you see it.
export async function readPage(pdf, n) {
  const { canvas, scale } = await pagePicture(pdf, n), worker = await ocrReader(), { data } = await worker.recognize(canvas, {}, { text: true, blocks: true }), h = canvas.height;
  const list = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words.map((w) => ({ w, base: l.baseline, tall: l.bbox.y1 - l.bbox.y0 })))));
  return list.filter(({ w }) => w.text.trim() && w.confidence > 25).map(({ w, base, tall }) => { const mid = (w.bbox.x0 + w.bbox.x1) / 2, y = base && base.x1 > base.x0 ? base.y0 + ((base.y1 - base.y0) * (mid - base.x0)) / (base.x1 - base.x0) : w.bbox.y1; return { text: w.text, x: w.bbox.x0 / scale, y: (h - y) / scale, w: (w.bbox.x1 - w.bbox.x0) / scale, h: Math.min(tall, (w.bbox.y1 - w.bbox.y0) * 1.5) / scale * 0.85 }; });
}

// Several files as one .zip (stored as they are: PDFs and pictures are compressed already).
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
export async function zip(files) {
  const parts = [], index = []; let at = 0; const enc = new TextEncoder();
  for (const { name, data } of files) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(await new Blob([data]).arrayBuffer()), label = enc.encode(name); let c = -1; for (const b of bytes) c = TABLE[(c ^ b) & 255] ^ (c >>> 8); c = (c ^ -1) >>> 0;
    const head = (central) => { const v = new DataView(new ArrayBuffer(central ? 46 : 30)); let o = 0; const p = (n, s) => { s === 4 ? v.setUint32(o, n, true) : v.setUint16(o, n, true); o += s; }; p(central ? 0x02014b50 : 0x04034b50, 4); if (central) p(20, 2); p(20, 2); p(0x800, 2); p(0, 2); p(0, 2); p(0x5a21, 2); p(c, 4); p(bytes.length, 4); p(bytes.length, 4); p(label.length, 2); p(0, 2); if (central) { p(0, 2); p(0, 2); p(0, 2); p(0, 4); p(at, 4); } return v.buffer; };
    index.push(head(true), label); parts.push(head(false), label, bytes); at += 30 + label.length + bytes.length;
  }
  const size = index.reduce((n, b) => n + b.byteLength, 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...index, end.buffer], { type: 'application/zip' });
}
