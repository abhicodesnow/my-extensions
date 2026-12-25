// A table of contents: the PDF's own, or one worked out from headings (bigger or bold lines) when it has none.
import { words } from './text.js';

export async function outlineOf(pdf, onProgress) {
  const own = await pdf.getOutline();
  if (own?.length) return { own: true, items: own.map(function map(i) { return { title: i.title, dest: i.dest, url: i.url, items: i.items.map(map) }; }) };
  return { own: false, items: nest(await headings(pdf, onProgress)) };
}

async function headings(pdf, onProgress) {
  const lines = [], used = new Map(), sizes = new Map(); // characters per font and per size: the most common is the body text
  for (let n = 1; n <= pdf.numPages; n++) {
    let line = null;
    for (const i of await words(pdf, n)) {
      if (!i.level) continue;
      const same = line && Math.abs(i.y - line.y) < Math.max(2, line.size * 0.35) && i.x > line.x1 - 4 && i.x - line.x1 < line.size * 2.5;
      if (i.str.trim()) {
        if (!same) lines.push((line = { page: n, x: i.x, x1: i.x, y: i.y, size: i.h, text: '', fonts: new Map(), order: lines.length }));
        else if (i.x - line.x1 > i.h * 0.15 && !/\s$/.test(line.text)) line.text += ' ';
        const c = i.str.trim().length, size = Math.round(i.h * 2) / 2;
        line.text += i.str; line.x1 = i.x + i.w; line.size = Math.max(line.size, i.h); line.fonts.set(i.font, (line.fonts.get(i.font) ?? 0) + c);
        used.set(i.font, (used.get(i.font) ?? 0) + c); sizes.set(size, (sizes.get(size) ?? 0) + c);
      } else if (same && i.str && !/\s$/.test(line.text)) line.text += ' ';
    }
    if (n % 10 === 0) { onProgress?.(n / pdf.numPages); await new Promise((r) => setTimeout(r)); }
  }
  const most = (m) => [...m].sort((a, b) => b[1] - a[1])[0]?.[0];
  const body = most(sizes), bodyFont = most(used), bold = await boldFonts(pdf, lines, bodyFont);
  const isBold = (l) => [...l.fonts].every(([f]) => bold.has(f));

  // The same words at the same height on many pages are a running header, not a heading.
  const repeats = new Map();
  for (const l of lines) { const k = l.text.replace(/\d+/g, '#').trim(); repeats.set(k, (repeats.get(k) ?? new Set()).add(l.page)); }

  let list = [];
  for (const l of lines) {
    const text = l.text.replace(/\s+/g, ' ').trim(), big = l.size / body, heavy = isBold(l);
    if (text.length < 3 || text.length > 140 || !/\p{L}{2}/u.test(text) || (repeats.get(l.text.replace(/\d+/g, '#').trim())?.size ?? 0) > 3) continue;
    const numbered = text.match(/^(?:(?:chapter|section|appendix|part)\s+)?((?:\d{1,2}|[A-Z])(?:\.\d{1,2})*)[.):]?\s+\p{L}/iu);
    const above = lines[l.order - 1], below = lines[l.order + 1];
    if (/[,;]$|^(figure|fig\.|table|algorithm|listing)\s*\d/i.test(text) || (/[.]$/.test(text) && !numbered)) continue;
    if (!(big >= 1.14 || (heavy && big >= 0.95))) continue;
    // Bold words at the start of a paragraph share their row with normal text; a heading has its row to itself.
    const alone = (o) => !o || o.page !== l.page || Math.abs(o.y - l.y) > l.size * 0.5 || Math.abs(o.x - l.x1) > body * 4;
    if (!alone(above) || !alone(below)) continue;
    const last = list.at(-1);
    if (last && last.page === l.page && last.order === l.order - 1 && Math.abs(last.size - l.size) < 0.15 && last.heavy === heavy && last.y - l.y < l.size * 1.7 && last.y > l.y && !numbered) { last.title += ` ${text}`; last.order = l.order; last.y0 = l.y; continue; } // a heading over two lines
    list.push({ title: text, page: l.page, top: l.y + l.size * 1.2, left: l.x, y: l.y, size: l.size, heavy, order: l.order, depth: numbered && /\d/.test(numbered[1]) ? numbered[1].split('.').length : 0 });
  }
  // Levels: numbers say it best (2.1 is under 2). Unnumbered headings go by their looks: like the numbered ones of the same
  // style, or else bigger is higher. In a numbered document, other odd big lines (authors, slogans) are not headings.
  const look = (h) => `${Math.round(h.size * 2)}${h.heavy}`, depths = new Map(), numberedOnes = list.filter((h) => h.depth);
  for (const h of numberedOnes) depths.set(look(h), Math.min(depths.get(look(h)) ?? 9, h.depth));
  if (numberedOnes.length >= 3) { const top = Math.max(...list.map((h) => h.size)); list = list.filter((h) => h.depth || depths.has(look(h)) || (h.heavy && h.size >= body * 1.05) || (h.page <= 2 && h.size === top)); }
  const steps = [...new Set(list.map((h) => Math.round(h.size * 2) / 2))].sort((a, b) => b - a);
  for (const h of list) h.level = h.depth || depths.get(look(h)) || 1 + Math.min(3, Math.max(0, steps.findIndex((s) => h.size >= s - 0.3)));
  if (list.length > pdf.numPages * 12 + 20) return list.filter((h) => h.size / body >= 1.14); // too many bold lines to be headings
  return list;
}

// Font names are only known once a page using them has been prepared, so look at one page per font.
async function boldFonts(pdf, lines, bodyFont) {
  const where = new Map(), bold = new Set();
  for (const l of lines) for (const f of l.fonts.keys()) if (f !== bodyFont && !where.has(f)) where.set(f, l.page);
  for (const n of new Set([...where.values()].slice(0, 60))) {
    const page = await pdf.getPage(n);
    await page.getOperatorList();
    for (const [f, p] of where) if (p === n && page.commonObjs.has(f)) { const font = page.commonObjs.get(f); if (font.black || font.bold || /bold|black|heavy|semibold|medi|CMBX/i.test(font.name)) bold.add(f); }
  }
  return bold;
}

function nest(list) {
  const root = [], open = [];
  for (const { title, page, top, left, level } of list) {
    const item = { title, page, top, left, items: [] };
    while (open.length && open.at(-1).level >= level) open.pop();
    (open.at(-1)?.item.items ?? root).push(item); open.push({ level, item });
  }
  return root;
}
