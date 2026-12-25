// Two PDFs side by side: words added, removed or moved, and anything that merely looks different.

async function wordsOf(pdf, tell) {
  const out = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n), items = (await page.getTextContent()).items; tell(n / pdf.numPages);
    for (const i of items) { if (!i.str?.trim()) continue; const [a, b, , , x, y] = i.transform, h = Math.hypot(i.transform[2], i.transform[3]) || i.height, size = i.width / Math.max(1, i.str.length); if (Math.abs(b) > 0.02 * Math.abs(a || 1)) continue; for (const m of i.str.matchAll(/\S+/g)) out.push({ t: m[0], page: n, x: x + m.index * size, y, w: m[0].length * size, h, glue: m.index === 0 }); }
  }
  // Words cut into pieces by the PDF (for spacing) are put together again, or two identical texts would seem to differ.
  const whole = []; for (const w of out) { const p = whole.at(-1); if (p && w.glue && p.page === w.page && Math.abs(p.y - w.y) < 1 && w.x - p.x - p.w < w.h * 0.12 && w.x > p.x) { p.t += w.t; p.w = w.x + w.w - p.x; } else whole.push(w); } return whole;
}
// Marks what isn't common to both: first by words that occur once in each (they fix the big picture), then exactly in between.
export function diff(a, b) {
  const pair = new Int32Array(a.length).fill(-1);
  const go = (a0, a1, b0, b1, deep) => {
    while (a0 < a1 && b0 < b1 && a[a0] === b[b0]) pair[a0++] = b0++; while (a0 < a1 && b0 < b1 && a[a1 - 1] === b[b1 - 1]) pair[--a1] = --b1; if (a0 >= a1 || b0 >= b1) return;
    const seen = new Map(); for (let i = a0; i < a1; i++) { const s = seen.get(a[i]) ?? [0, 0, 0, 0]; s[0]++; s[1] = i; seen.set(a[i], s); } for (let j = b0; j < b1; j++) { const s = seen.get(b[j]); if (s) { s[2]++; s[3] = j; } }
    const once = [...seen.values()].filter((s) => s[0] === 1 && s[2] === 1).sort((p, q) => p[1] - q[1]);
    if (once.length && deep < 60) { // the longest run of them in the same order
      const tops = [], from = []; once.forEach((s, i) => { let lo = 0, hi = tops.length; while (lo < hi) { const m = (lo + hi) >> 1; if (once[tops[m]][3] < s[3]) lo = m + 1; else hi = m; } from[i] = lo ? tops[lo - 1] : -1; tops[lo] = i; });
      const chain = []; for (let i = tops.at(-1); i >= 0; i = from[i]) chain.unshift(once[i]); let [x, y] = [a0, b0]; for (const s of chain) { go(x, s[1], y, s[3], deep + 1); pair[s[1]] = s[3]; x = s[1] + 1; y = s[3] + 1; } return go(x, a1, y, b1, deep + 1);
    }
    const n = a1 - a0, m = b1 - b0; if (n * m > 9e6) return; // two long unrelated stretches: replaced as a whole
    const t = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1)); for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = a[a0 + i] === b[b0 + j] ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) if (a[a0 + i] === b[b0 + j]) pair[a0 + i++] = b0 + j++; else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++;
  };
  go(0, a.length, 0, b.length, 0); return pair;
}
export async function comparePdfs(one, two, tell = () => {}) {
  const A = await wordsOf(one, (p) => tell(p / 2)), B = await wordsOf(two, (p) => tell(0.5 + p / 2)), pair = diff(A.map((w) => w.t), B.map((w) => w.t)), inB = new Uint8Array(B.length); pair.forEach((j) => j >= 0 && (inB[j] = 1));
  const runs = (list, gone) => { const out = []; list.forEach((w, i) => { if (!gone(i)) return; const r = out.at(-1); if (r && r.to === i - 1) { r.to = i; r.words.push(w); } else out.push({ from: i, to: i, words: [w] }); }); return out; }, removed = runs(A, (i) => pair[i] < 0), added = runs(B, (j) => !inB[j]);
  const moved = []; for (const r of removed) { if (r.words.length < 4) continue; const s = r.words.map((w) => w.t).join(' '), t = added.find((q) => !q.moved && q.words.map((w) => w.t).join(' ') === s); if (t) { r.moved = t.moved = true; moved.push([r, t]); } } // taken out here and put in there, word for word
  const votes = new Map(); pair.forEach((j, i) => { if (j < 0) return; const k = `${B[j].page}`, v = votes.get(k) ?? new Map(); v.set(A[i].page, (v.get(A[i].page) ?? 0) + 1); votes.set(k, v); });
  const pages = []; let next = 1; for (let n = 1; n <= two.numPages; n++) { const v = votes.get(`${n}`), best = v && [...v].sort((p, q) => q[1] - p[1])[0][0]; const left = best ?? (n <= one.numPages && !pages.some((p) => p[0] === n) ? n : null); while (left && next < left) { if (!pages.some((p) => p[0] === next)) pages.push([next, null]); next++; } pages.push([left, n]); if (left) next = Math.max(next, left + 1); } while (next <= one.numPages) { if (!pages.some((p) => p[0] === next)) pages.push([next, null]); next++; }
  return { pages, removed, added, moved };
}

export async function showCompare(app, one, two, names) {
  const view = document.createElement('section'); view.id = 'compare'; view.innerHTML = `<header><b></b><span class="sum" role="status"></span><button type="button" name="prev" data-icon="up" title="Previous change"></button><button type="button" name="next" data-icon="down" title="Next change"></button><label><input type="checkbox" name="looks" checked> Show differences in looks</label><button type="button" name="close" data-icon="x" title="Close (Esc)"></button></header><div class="heads"><span></span><span></span></div><div class="both"></div>`;
  app.drawIcons(view); view.querySelector('b').textContent = 'Compare'; view.querySelectorAll('.heads span').forEach((s, i) => (s.textContent = names[i])); document.body.append(view); document.body.classList.add('comparing'); const sum = view.querySelector('.sum'), both = view.querySelector('.both');
  const close = () => { see?.disconnect(); view.remove(); document.body.classList.remove('comparing'); removeEventListener('keydown', esc, true); two.loadingTask.destroy(); }, esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } }; let see; addEventListener('keydown', esc, true); view.querySelector('[name=close]').onclick = close;
  const r = await comparePdfs(one, two, (p) => (sum.textContent = `Comparing… ${Math.round(p * 100)}%`)); if (!view.isConnected) return;
  const n = (list) => list.filter((q) => !q.moved).length, bits = [[n(r.added), 'added'], [n(r.removed), 'removed'], [r.moved.length, 'moved']].filter(([k]) => k).map(([k, t]) => `${k} ${t}`); const say = (looks) => (sum.textContent = bits.length || looks ? [...bits, looks ? `${looks} look different` : ''].filter(Boolean).join(' · ') : 'The text is the same');
  let looks = 0; say(0); view.dataset.result = JSON.stringify({ added: n(r.added), removed: n(r.removed), moved: r.moved.length });
  const boxes = (runs, page) => runs.flatMap((q) => { const out = []; for (const w of q.words) { if (w.page !== page) continue; const l = out.at(-1); if (l && Math.abs(l.y - w.y) < 1) { l.x1 = w.x + w.w; } else out.push({ x0: w.x, x1: w.x + w.w, y: w.y, h: w.h, moved: q.moved }); } return out; });
  see = new IntersectionObserver((list) => { for (const e of list) if (e.isIntersecting && !e.target.done) { e.target.done = true; draw(e.target); } }, { root: both, rootMargin: '600px' });
  for (const [a, b] of r.pages) { const row = document.createElement('div'); row.className = 'row'; row.pair = [a, b]; for (const [pdf, k, runs, kind] of [[one, a, r.removed, 'gone'], [two, b, r.added, 'new']]) { const s = document.createElement('div'); s.className = 'side'; if (k) { const page = await pdf.getPage(k), v = page.getViewport({ scale: 1 }); s.style.aspectRatio = `${v.width} / ${v.height}`; for (const q of boxes(runs, k)) { const d = document.createElement('i'), [x0, y0] = v.convertToViewportPoint(q.x0, q.y - q.h * 0.22), [x1, y1] = v.convertToViewportPoint(q.x1, q.y + q.h * 0.9); d.className = q.moved ? 'moved' : kind; Object.assign(d.style, { left: `${(Math.min(x0, x1) / v.width) * 100}%`, top: `${(Math.min(y0, y1) / v.height) * 100}%`, width: `${(Math.abs(x1 - x0) / v.width) * 100}%`, height: `${(Math.abs(y1 - y0) / v.height) * 100}%` }); s.append(d); } const l = document.createElement('small'); l.textContent = `Page ${k}`; s.append(l); } else s.classList.add('none'); row.append(s); } both.append(row); see.observe(row); }
  async function draw(row) {
    const made = []; for (const [i, pdf] of [[0, one], [1, two]]) { const k = row.pair[i]; if (!k) continue; const page = await pdf.getPage(k), side = row.children[i], v = page.getViewport({ scale: 1 }), vp = page.getViewport({ scale: (Math.max(300, side.clientWidth) * Math.min(2, devicePixelRatio)) / v.width }), c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height; await page.render({ canvas: c, viewport: vp }).promise; side.prepend(c); made.push(c); }
    if (made.length < 2) return; // small tiles whose pixels differ, joined into areas, unless a change of words explains them
    const W = 400, H = Math.round((W * made[0].height) / made[0].width), px = made.map((c) => { const x = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0, W, H); return x.getImageData(0, 0, W, H).data; }), T = 8, cw = Math.ceil(W / T), ch = Math.ceil(H / T), hot = new Uint8Array(cw * ch);
    for (let ty = 0; ty < ch; ty++) for (let tx = 0; tx < cw; tx++) { let d = 0; for (let y = ty * T; y < Math.min(H, ty * T + T); y++) for (let x = tx * T; x < Math.min(W, tx * T + T); x++) { const i = (y * W + x) * 4; d += Math.abs(px[0][i] - px[1][i]) + Math.abs(px[0][i + 1] - px[1][i + 1]) + Math.abs(px[0][i + 2] - px[1][i + 2]); } hot[ty * cw + tx] = d > T * T * 26 ? 1 : 0; }
    const side = row.children[1], known = [...row.querySelectorAll('i')].map((e) => ['left', 'top', 'width', 'height'].map((k) => parseFloat(e.style[k]) / 100)), areas = [];
    for (let s = 0; s < hot.length; s++) if (hot[s] === 1) { const q = [s]; hot[s] = 2; let [x0, y0, x1, y1] = [cw, ch, 0, 0]; while (q.length) { const c = q.pop(), x = c % cw, y = (c / cw) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < cw && ny < ch && hot[ny * cw + nx] === 1) { hot[ny * cw + nx] = 2; q.push(ny * cw + nx); } } } areas.push([x0 / cw, y0 / ch, x1 / cw, y1 / ch]); }
    for (const [x0, y0, x1, y1] of areas) { if (known.some(([l, t, w, h]) => x0 < l + w && x1 > l && y0 < t + h && y1 > t)) continue; const d = document.createElement('i'); d.className = 'looks'; Object.assign(d.style, { left: `${x0 * 100}%`, top: `${y0 * 100}%`, width: `${(x1 - x0) * 100}%`, height: `${(y1 - y0) * 100}%` }); side.append(d); looks++; } say(looks); view.dataset.looks = looks;
  }
  view.querySelector('[name=looks]').onchange = (e) => both.classList.toggle('plain', !e.target.checked); let at = -1;
  const hop = (by) => { const all = [...both.querySelectorAll('i')].filter((i) => i.offsetParent); if (!all.length) return; at = (at + by + all.length) % all.length; all.forEach((x, i) => x.classList.toggle('now', i === at)); all[at].scrollIntoView({ block: 'center', behavior: 'smooth' }); }; view.querySelector('[name=next]').onclick = () => hop(1); view.querySelector('[name=prev]').onclick = () => hop(at < 0 ? 0 : -1);
}
