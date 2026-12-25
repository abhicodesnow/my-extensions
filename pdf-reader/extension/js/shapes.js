// The drawn markups: how they look on screen, where they are, and moving and resizing them. All in the PDF's own units.
const NS = 'http://www.w3.org/2000/svg';
export const FONTS = { sans: 'Helvetica, Arial, "Liberation Sans", sans-serif', serif: '"Times New Roman", Times, "Liberation Serif", serif', mono: '"Courier New", Courier, "Liberation Mono", monospace' };
export const fontCss = (f = 'sans') => ({ family: FONTS[f.split('-')[0]], weight: /bold/.test(f) ? 700 : 400, style: /italic/.test(f) ? 'italic' : 'normal' });
const pen = new OffscreenCanvas(1, 1).getContext('2d');
export function textWidth(text, size, font) { const c = fontCss(font); pen.font = `${c.style} ${c.weight} 100px ${c.family}`; return (pen.measureText(text).width * size) / 100; }
export const isShape = (m) => !['mark', 'underline', 'strike', 'squiggly', 'note'].includes(m.kind);
export const isSolid = (m) => ['text', 'callout', 'stamp', 'image'].includes(m.kind); // can be grabbed anywhere, not only by the outline

const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v); parent?.append(e); return e; };
export const norm = ([a, b, c, d]) => [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
export function bounds(m) {
  if (m.box) return norm(m.box);
  const p = m.paths?.flat() ?? m.pts ?? (m.rects ?? []).flatMap((r) => [[r[0], r[1]], [r[2], r[3]]]);
  if (!p.length) return [m.x - 9, m.y - 9, m.x + 9, m.y + 9];
  return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
}
export function edgeOf({ box, pts: [[px, py]] }) { const [x0, y0, x1, y1] = norm(box); return py >= y0 && py <= y1 || Math.abs(px - (x0 + x1) / 2) / (x1 - x0) > Math.abs(py - (y0 + y1) / 2) / (y1 - y0) ? [px < (x0 + x1) / 2 ? x0 : x1, (y0 + y1) / 2] : [(x0 + x1) / 2, py < (y0 + y1) / 2 ? y0 : y1]; }

// Draws one markup into an svg whose units are the page's pixels at this zoom.
export function drawShape(m, vp, hex, svg) {
  const P = (p) => vp.convertToViewportPoint(p[0], p[1]), k = vp.scale, w = Math.max(0.5, (m.width ?? 1.5) * k), g = el('g', { 'data-id': m.id, opacity: m.opacity ?? 1 }, svg), stroke = { stroke: hex, 'stroke-width': w, fill: 'none', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const B = m.box && norm([...P(m.box), ...P(m.box.slice(2))]), rect = B && { x: B[0], y: B[1], width: B[2] - B[0], height: B[3] - B[1] };
  const arrow = (a, b, size) => { const t = Math.atan2(a[1] - b[1], a[0] - b[0]), at = (s) => `${b[0] + size * Math.cos(t + s)},${b[1] + size * Math.sin(t + s)}`; el('polygon', { points: `${b.join()} ${at(0.45)} ${at(-0.45)}`, fill: hex }, g); };
  const write = (box) => (m.text ?? '').split('\n').forEach((line, i) => { const c = fontCss(m.font), t = el('text', { x: box.x + 2 * k, y: box.y + m.size * k * (0.95 + 1.2 * i), fill: hex, 'font-size': m.size * k, 'font-family': c.family, 'font-weight': c.weight, 'font-style': c.style, style: 'white-space:pre' }, g); t.textContent = line; });
  switch (m.kind) {
    case 'ink': for (const path of m.paths) { const q = path.map(P); el('path', { ...stroke, d: q.length < 3 ? `M${q.join('L')}` : `M${q[0]}${q.slice(1, -1).map((p, i) => `Q${p} ${(p[0] + q[i + 2][0]) / 2},${(p[1] + q[i + 2][1]) / 2}`).join('')}L${q.at(-1)}` }, g); } break;
    case 'rect': el('rect', { ...rect, ...stroke, fill: m.fill ?? 'none', 'stroke-linejoin': 'miter' }, g); break;
    case 'ellipse': el('ellipse', { cx: (B[0] + B[2]) / 2, cy: (B[1] + B[3]) / 2, rx: rect.width / 2, ry: rect.height / 2, ...stroke, fill: m.fill ?? 'none' }, g); break;
    case 'line': case 'arrow': { const [a, b] = m.pts.map(P); el('path', { ...stroke, d: `M${a}L${b}` }, g); if (m.kind === 'arrow') arrow(a, b, w * 5 + 3 * k); break; }
    case 'measure': { const q = m.pts.map(P); el('path', { ...stroke, d: `M${q.join('L')}${m.mode === 'area' ? 'Z' : ''}`, fill: m.mode === 'area' ? `${hex}22` : 'none', 'stroke-dasharray': `${4 * k} ${3 * k}` }, g); for (const p of q) el('circle', { cx: p[0], cy: p[1], r: 2.4 * k, fill: hex }, g);
      const mid = m.mode === 'area' ? [q.reduce((s, p) => s + p[0], 0) / q.length, q.reduce((s, p) => s + p[1], 0) / q.length] : [(q.at(-2)[0] + q.at(-1)[0]) / 2, (q.at(-2)[1] + q.at(-1)[1]) / 2 - 9 * k], size = 10 * k, tw = textWidth(m.label ?? '', size) + 8 * k; el('rect', { x: mid[0] - tw / 2, y: mid[1] - size * 0.8, width: tw, height: size * 1.5, rx: 3 * k, fill: hex }, g); el('text', { x: mid[0], y: mid[1] + size * 0.3, fill: '#fff', 'font-size': size, 'text-anchor': 'middle', 'font-family': FONTS.sans }, g).textContent = m.label ?? ''; break; }
    case 'callout': { const tip = P(m.pts[0]), edge = P(edgeOf(m)); el('path', { ...stroke, d: `M${edge}L${tip}` }, g); arrow(edge, tip, w * 5); el('rect', { ...rect, ...stroke, fill: '#fff' }, g); write(rect); break; }
    case 'text': write(rect); break;
    case 'image': el('image', { ...rect, href: m.png, preserveAspectRatio: 'none' }, g); break;
    case 'stamp': { const h = rect.height, W = rect.width, big = Math.min(h * 0.44, (W * 0.84) / textWidth(m.text, 1, 'sans-bold')), small = m.sub ? Math.min(h * 0.2, (W * 0.86) / textWidth(m.sub, 1)) : 0, t = { fill: hex, 'text-anchor': 'middle', 'font-family': FONTS.sans, x: rect.x + W / 2 };
      el('rect', { x: rect.x + h * 0.05, y: rect.y + h * 0.05, width: W - h * 0.1, height: h * 0.9, fill: 'none', stroke: hex, 'stroke-width': h * 0.05 }, g); el('text', { ...t, y: rect.y + h * (m.sub ? 0.55 : 0.66), 'font-size': big, 'font-weight': 700 }, g).textContent = m.text; if (m.sub) el('text', { ...t, y: rect.y + h * 0.83, 'font-size': small }, g).textContent = m.sub; break; }
    case 'redact': el('rect', { ...rect, fill: 'rgba(0,0,0,.82)', stroke: '#e5484d', 'stroke-width': 1.5 }, g); break;
  }
  return g;
}

const toLine = (x, y, [ax, ay], [bx, by]) => { const l = (bx - ax) ** 2 + (by - ay) ** 2, t = l ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l)) : 0; return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)); };
export function hits(m, x, y, slack = 4) {
  const near = slack + (m.width ?? 1) / 2, chain = (q, closed) => q.some((p, i) => (i || closed) && toLine(x, y, q[i ? i - 1 : q.length - 1], p) < near), [x0, y0, x1, y1] = bounds(m), inside = x > x0 - slack && x < x1 + slack && y > y0 - slack && y < y1 + slack;
  if (!inside && m.kind !== 'callout') return false;
  if (m.kind === 'ink') return m.paths.some((q) => chain(q));
  if (m.kind === 'line' || m.kind === 'arrow') return chain(m.pts);
  if (m.kind === 'measure') return chain(m.pts, m.mode === 'area');
  if (m.kind === 'callout') return inside || toLine(x, y, m.pts[0], edgeOf(m)) < near;
  if (m.kind === 'rect' || m.kind === 'ellipse') return !!m.fill || !(x > x0 + near && x < x1 - near && y > y0 + near && y < y1 - near);
  return inside;
}
export function moveBy(m, dx, dy) {
  const p = ([x, y]) => [x + dx, y + dy];
  if (m.box) m.box = [m.box[0] + dx, m.box[1] + dy, m.box[2] + dx, m.box[3] + dy];
  if (m.pts) m.pts = m.pts.map(p); if (m.paths) m.paths = m.paths.map((q) => q.map(p)); if (m.x != null) { m.x += dx; m.y += dy; }
}
export function fitTo(m, to) { // stretches a markup into a new box
  const a = bounds(m), sx = (to[2] - to[0]) / (a[2] - a[0] || 1), sy = (to[3] - to[1]) / (a[3] - a[1] || 1), p = ([x, y]) => [to[0] + (x - a[0]) * sx, to[1] + (y - a[1]) * sy];
  if (m.box) m.box = to; else if (m.paths) m.paths = m.paths.map((q) => q.map(p)); else if (m.pts) m.pts = m.pts.map(p);
}
