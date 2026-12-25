// Finds what's printed on a page by looking at it: the line or box of a paper form under the pointer, and the colours of a piece of text.
// It works from the picture of the page, so it's the same for scans.
export function look(view) {
  const c = view.canvas; if (!c?.width) return null;
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); ctx.canvas.width = c.width; ctx.canvas.height = c.height; ctx.drawImage(c, 0, 0);
  const { data } = ctx.getImageData(0, 0, c.width, c.height), W = c.width, H = c.height, k = W / view.viewport.width; // canvas pixels per screen pixel
  return { W, H, k, pt: k * view.viewport.scale, data, dark: (x, y) => { const i = (y * W + x) * 4; return x >= 0 && y >= 0 && x < W && y < H && data[i] + data[i + 1] + data[i + 2] < 480; } };
}
// x, y: screen pixels on the page. Answers in the same: { kind: 'box' | 'line', x0, x1, y0, y1 }
export function fieldAt(page, x, y) {
  const { dark, pt, k } = page, cx = Math.round(x * k), cy = Math.round(y * k), out = (r) => ({ ...r, x0: r.x0 / k, x1: r.x1 / k, y0: r.y0 / k, y1: r.y1 / k });
  const ray = (dx, dy, far) => { for (let d = 0; d < far * pt; d++) if (dark(cx + dx * d, cy + dy * d)) return d; return -1; };
  const share = (n, f) => { let c = 0; for (let i = 0; i < n; i++) if (f(i)) c++; return c / Math.max(1, n); };
  // A tick box: walls on all four sides, close by, about square.
  const [l, r, u, d] = [ray(-1, 0, 20), ray(1, 0, 20), ray(0, -1, 20), ray(0, 1, 20)];
  if (Math.min(l, r, u, d) > 0) {
    const w = l + r, h = u + d; if (w > 5 * pt && w < 24 * pt && Math.abs(w - h) < 0.35 * Math.max(w, h)) {
      const side = (n, at) => share(n, (i) => [-1, 0, 1].some((o) => at(i, o)));
      if (side(w, (i, o) => dark(cx - l + i, cy - u + o)) > 0.9 && side(w, (i, o) => dark(cx - l + i, cy + d + o)) > 0.9 && side(h, (i, o) => dark(cx - l + o, cy - u + i)) > 0.9 && side(h, (i, o) => dark(cx + r + o, cy - u + i)) > 0.9) return out({ kind: 'box', x0: cx - l, x1: cx + r, y0: cy - u, y1: cy + d });
    }
  }
  // A line to write on, at the pointer or just below: solid, dashed or dotted.
  for (let yy = cy - Math.round(3 * pt); yy < cy + 26 * pt; yy++) {
    const reach = (dir) => { let last = cx, gap = 0; for (let i = 0; gap < 6 * pt; i++) { const xx = cx + dir * i; if (xx < 0 || xx >= page.W) break; if (dark(xx, yy)) { last = xx; gap = 0; } else gap++; } return last; };
    const x0 = reach(-1), x1 = reach(1), wide = x1 - x0; if (wide < 32 * pt) continue;
    const full = share(wide, (i) => dark(x0 + i, yy)), around = (o) => share(wide, (i) => dark(x0 + i, yy + Math.round(o * pt)));
    if (full < 0.93 && !(full > 0.08 && around(-2.5) < 0.02 && around(2.5) < 0.12)) continue; // words have ink above and below, a row of dots doesn't
    let thick = 0; while (thick < 5 * pt && share(wide, (i) => dark(x0 + i, yy + thick)) > full * 0.6) thick++;
    if (thick > 3 * pt) continue; // a filled area, not a line
    let top = 0; for (let i = Math.round(3 * pt); i < 60 * pt; i++) if (share(Math.min(wide, 60 * pt), (j) => dark(cx - Math.round(Math.min(30 * pt, cx - x0)) + j, yy - i)) > 0.93) { top = i; break; }
    return out({ kind: 'line', x0, x1, y0: yy - top, y1: yy, height: top / pt });
  }
  return null;
}
// The paper's colour and the ink's, within a piece of the page (screen pixels).
export function colours(page, x0, y0, x1, y1) {
  const { data, W, H, k } = page, count = new Map(); let sum = null, n = 0;
  const each = (f) => { for (let y = Math.max(0, Math.round(y0 * k)); y < Math.min(H, y1 * k); y++) for (let x = Math.max(0, Math.round(x0 * k)); x < Math.min(W, x1 * k); x++) { const i = (y * W + x) * 4; f(data[i], data[i + 1], data[i + 2]); } };
  each((r, g, b) => { const q = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3), c = count.get(q) ?? [0, 0, 0, 0]; c[0]++; c[1] += r; c[2] += g; c[3] += b; count.set(q, c); });
  const top = [...count.values()].sort((a, b) => b[0] - a[0])[0] ?? [1, 255, 255, 255], paper = top.slice(1).map((v) => v / top[0]); let far = 0;
  each((r, g, b) => { far = Math.max(far, Math.abs(r - paper[0]) + Math.abs(g - paper[1]) + Math.abs(b - paper[2])); });
  sum = [0, 0, 0]; each((r, g, b) => { if (Math.abs(r - paper[0]) + Math.abs(g - paper[1]) + Math.abs(b - paper[2]) > far * 0.85) { sum[0] += r; sum[1] += g; sum[2] += b; n++; } });
  const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`; return { paper: hex(paper), ink: far > 220 && n ? hex(sum.map((v) => v / n)) : '#000000' };
}
