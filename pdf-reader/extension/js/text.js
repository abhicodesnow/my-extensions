// The words of a page with their places, read once and shared by search marks, columns, outline and copying.
const pages = new Map();
// Words joined into lines, as you'd edit them. A wide gap (another column, a table cell) starts a new one.
export function lines(items) {
  const out = [];
  for (const i of items) {
    if (!i.str || !i.level || !i.h) continue; const l = out.at(-1);
    if (l && Math.abs(l.y - i.y) < i.h * 0.3 && i.x > l.x1 - i.h * 0.5 && i.x - l.x1 < i.h * 1.6) { if (i.x - l.x1 > i.h * 0.15 && !/\s$/.test(l.text) && !/^\s/.test(i.str)) l.text += ' '; l.text += i.str; l.x1 = Math.max(l.x1, i.x + i.w); if (i.str.trim().length > l.best) { l.best = i.str.trim().length; l.font = i.font; l.h = i.h; } }
    else if (i.str.trim()) out.push({ text: i.str, x0: i.x, x1: i.x + i.w, y: i.y, h: i.h, font: i.font, best: i.str.trim().length });
  }
  return out.map((l) => ({ ...l, text: l.text.trimEnd() }));
}
export function reset() { pages.clear(); }
export function words(pdf, n) {
  if (!pages.has(n)) pages.set(n, pdf.getPage(n).then((p) => p.getTextContent()).then(({ items }) => items.filter((i) => i.str !== undefined).map((i) => {
    const [a, b, , d, x, y] = i.transform;
    return { str: i.str, eol: i.hasEOL, font: i.fontName, x, y, w: i.width, h: Math.hypot(b, d) || i.height, level: Math.abs(b) < 0.01 * Math.abs(a || 1) }; // level: written straight across, not turned
  })));
  return pages.get(n);
}
