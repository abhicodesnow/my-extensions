// Your signatures and initials: drawn, typed or from a photo. Kept in this browser only, as pictures with a clear background.
import { get, newId, set } from './store.js';
const SCRIPTS = { 'Dancing Script': 'DancingScript', 'Great Vibes': 'GreatVibes', Caveat: 'Caveat' };
export const signatures = () => get('signatures', []);
export async function removeSignature(id) { await set('signatures', (await signatures()).filter((s) => s.id !== id)); }

function trim(canvas) { // cuts off the empty edges
  const c = canvas.getContext('2d', { willReadFrequently: true }), { width: w, height: h } = canvas, d = c.getImageData(0, 0, w, h).data; let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null; const p = 4, out = document.createElement('canvas'); out.width = x1 - x0 + 1 + 2 * p; out.height = y1 - y0 + 1 + 2 * p; out.getContext('2d').drawImage(canvas, p - x0, p - y0); return out;
}
// A photo of a signature: the paper (uneven light and all) becomes clear, the ink stays.
export function clean(image) {
  const k = Math.min(1, 1000 / Math.max(image.width, image.height)), c = document.createElement('canvas'); c.width = Math.round(image.width * k); c.height = Math.round(image.height * k); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(image, 0, 0, c.width, c.height);
  const img = x.getImageData(0, 0, c.width, c.height), d = img.data; let clear = 0; for (let i = 3; i < d.length; i += 4) if (d[i] < 200) clear++; if (clear > d.length / 4 * 0.2) return trim(c); // it's clear already
  const soft = document.createElement('canvas'); soft.width = c.width; soft.height = c.height; const s = soft.getContext('2d', { willReadFrequently: true }); s.filter = `blur(${Math.max(8, c.width / 24)}px)`; s.drawImage(c, 0, 0); const p = s.getImageData(0, 0, c.width, c.height).data; // the light around each spot
  let most = 1; const how = new Float32Array(d.length / 4); for (let i = 0; i < d.length; i += 4) { const a = Math.max(0, (p[i] + p[i + 1] + p[i + 2] - d[i] - d[i + 1] - d[i + 2]) / 3); how[i / 4] = a; if (a > most) most = a; }
  for (let i = 0; i < d.length; i += 4) d[i + 3] = Math.max(0, Math.min(255, ((how[i / 4] / most - 0.22) / 0.33) * 255)); x.putImageData(img, 0, 0); return trim(c);
}

export async function newSignature(app) {
  const box = document.createElement('div'); box.className = 'signbox';
  box.innerHTML = `<div class="tabs" role="tablist"><button type="button" role="tab" data-how="draw" aria-selected="true">Draw</button><button type="button" role="tab" data-how="type" aria-selected="false">Type</button><button type="button" role="tab" data-how="photo" aria-selected="false">Picture</button></div>
    <div data-pane="draw"><canvas width="900" height="300" aria-label="Sign here"></canvas><button type="button" name="wipe">Clear</button></div>
    <div data-pane="type" hidden><input placeholder="Your name" aria-label="Your name" maxlength="60"><div class="scripts"></div></div>
    <div data-pane="photo" hidden><input type="file" accept="image/png,image/jpeg,image/webp" aria-label="Picture of your signature"><p class="dim">A photo on white paper is fine: the background is removed.</p><div class="clear"></div></div>
    <div class="row"><span class="inks"></span><label><input type="checkbox" name="initials"> These are my initials</label></div>`;
  const pad = box.querySelector('canvas'), ctx = pad.getContext('2d', { willReadFrequently: true }), name = box.querySelector('[data-pane=type] input'); let how = 'draw', ink = '#1b2a6b', script = 'Dancing Script', photo = null, strokes = [];
  const paint = () => { ctx.clearRect(0, 0, 900, 300); ctx.strokeStyle = ctx.fillStyle = ink; ctx.lineCap = ctx.lineJoin = 'round'; for (const s of strokes) for (let i = 1; i < s.length; i++) { const [a, b] = [s[i - 1], s[i]]; ctx.lineWidth = b[2]; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); } };
  pad.onpointerdown = (e) => { pad.setPointerCapture(e.pointerId); const r = pad.getBoundingClientRect(), at = (q) => [(q.clientX - r.left) * 900 / r.width, (q.clientY - r.top) * 300 / r.height], s = [[...at(e), 6]]; strokes.push(s); let t = e.timeStamp; pad.onpointermove = (m) => { for (const q of m.getCoalescedEvents?.() ?? [m]) { const p = at(q), l = s.at(-1), v = Math.hypot(p[0] - l[0], p[1] - l[1]) / Math.max(1, q.timeStamp - t); t = q.timeStamp; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 1.5) s.push([...p, l[2] * 0.75 + Math.max(2.6, 8 - v * 1.6) * 0.25]); } paint(); }; pad.onpointerup = pad.onpointercancel = () => (pad.onpointermove = null); }; // thinner where the hand is quick
  box.querySelector('[name=wipe]').onclick = () => { strokes = []; paint(); };
  await Promise.all(Object.entries(SCRIPTS).map(async ([f, file]) => { if (![...document.fonts].some((x) => x.family.replace(/"/g, '') === f)) { const face = new FontFace(f, `url(${chrome.runtime.getURL(`fonts/${file}.ttf`)})`); document.fonts.add(await face.load()); } }));
  const scripts = box.querySelector('.scripts'), show = () => scripts.replaceChildren(...Object.keys(SCRIPTS).map((f) => { const b = document.createElement('button'); b.type = 'button'; b.style.fontFamily = `"${f}"`; b.style.color = ink; b.textContent = name.value || 'Your name'; b.ariaPressed = f === script; b.onclick = () => { script = f; show(); }; return b; })); name.oninput = show; show();
  box.querySelector('[type=file]').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; try { photo = clean(await createImageBitmap(f)); } catch { photo = null; } box.querySelector('.clear').replaceChildren(photo ?? 'No ink found in that picture.'); };
  box.querySelector('.inks').append(...['#1b2a6b', '#111111', '#0b5cad'].map((c) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'swatch'; b.style.setProperty('--c', c); b.ariaLabel = `Ink ${c}`; b.ariaPressed = c === ink; b.onclick = () => { ink = c; box.querySelectorAll('.inks .swatch').forEach((x) => (x.ariaPressed = x === b)); paint(); show(); }; return b; }));
  box.querySelector('.tabs').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; how = b.dataset.how; box.querySelectorAll('.tabs button').forEach((x) => (x.ariaSelected = x === b)); box.querySelectorAll('[data-pane]').forEach((x) => (x.hidden = x.dataset.pane !== how)); if (how === 'type') name.focus(); };
  const made = await app.dialog('New signature', box, [['Save', () => {
    let c = null; if (how === 'draw') c = trim(pad); else if (how === 'photo') c = photo;
    else if (name.value.trim()) { const t = document.createElement('canvas'); t.width = 1800; t.height = 420; const x = t.getContext('2d', { willReadFrequently: true }); x.font = `170px "${script}"`; x.fillStyle = ink; x.textBaseline = 'middle'; x.fillText(name.value.trim(), 60, 210, 1680); c = trim(t); }
    return c ? { id: newId(), initials: box.querySelector('[name=initials]').checked, png: c.toDataURL('image/png'), ratio: c.width / c.height } : 'empty';
  }], ['Cancel', null]]);
  if (made === 'empty') { app.toast('There was nothing to save'); return null; }
  if (made) await set('signatures', [...(await signatures()), made]); return made;
}
