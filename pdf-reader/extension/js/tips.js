// Names for the icon buttons: shown at once when you move along a toolbar, with the key that does the same. The browser's own
// tooltips take a second and look different everywhere, so `title` is taken away while ours is up.
const tip = document.createElement('div'); tip.id = 'tip'; tip.className = 'tip'; tip.hidden = true; tip.role = 'tooltip';
let on = null, wait = 0, last = 0;
function hide() { clearTimeout(wait); if (!on) return; if (!on.title) on.title = on.dataset.tip; delete on.dataset.tip; on = null; if (!tip.hidden) last = performance.now(); tip.hidden = true; }
function show(b) {
  const [, name, key] = b.dataset.tip.match(/^(.*?)(?: \(([^()]+)\))?$/s); tip.textContent = name; if (key) { const k = document.createElement('kbd'); k.textContent = key; tip.append(k); }
  tip.hidden = false; const r = b.getBoundingClientRect(), up = r.top > innerHeight / 2 && r.top > 50; tip.style.left = `${Math.max(6, Math.min(innerWidth - tip.offsetWidth - 6, r.left + r.width / 2 - tip.offsetWidth / 2))}px`; tip.style.top = `${up ? r.top - tip.offsetHeight - 8 : r.bottom + 8}px`;
}
function over(b, now) {
  if (b === on) return; hide(); if (!b?.title || b.closest('dialog, .textLayer, .annotationLayer')) return; // a dialog covers ours; the browser's still works there
  on = b; b.dataset.tip = b.title; b.title = ''; wait = setTimeout(() => (b.isConnected ? show(b) : hide()), now || performance.now() - last < 400 ? 0 : 350);
}
export function tips() {
  document.body.append(tip); document.addEventListener('pointerover', (e) => e.pointerType !== 'touch' && over(e.target.closest?.('[title], [data-tip]')));
  document.addEventListener('focusin', (e) => e.target.matches?.('button[title]:focus-visible') && over(e.target, true)); for (const t of ['pointerdown', 'keydown', 'scroll', 'focusout', 'pointerleave']) document.addEventListener(t, hide, { capture: t !== 'pointerleave', passive: true });
}
