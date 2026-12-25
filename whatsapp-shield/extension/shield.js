// Works with shield.css, which hides everything by itself. This script only ever shows things:
// it separates the single chats and messages from the rest, and marks the one you're pointing at.
const ROW = '[role="row"], [role="listitem"], footer';
const AREA = '#pane-side, #main, [data-testid="drawer-left"], [data-testid="drawer-right"], [data-shield-area]';
const VIEWER = '[data-animate-media-viewer], [data-animate-status-viewer]';
const EMOJI = '#expressions-panel-container';
const BUBBLE = '[data-testid="msg-container"]';

// Everything between an area and its rows is a path: not blurred itself, but all that hangs off it is.
function openPath(row) {
  if (!row.closest(AREA) || row.parentElement.closest(ROW)) return;
  for (let e = row.parentElement; !e.matches(AREA) && !e.hasAttribute('data-shield-path'); e = e.parentElement) e.setAttribute('data-shield-path', '');
}
// Panels that open beside the chat are private because of where they are, whatever they're called.
function markPanels() {
  const main = document.getElementById('main');
  for (let e of main ? [main, main.parentElement] : []) {
    while ((e = e.nextElementSibling)) {
      if (e.matches(`${AREA}, ${EMOJI}, script, style`) || e.querySelector(EMOJI)) continue;
      e.setAttribute('data-shield-area', '');
      e.querySelectorAll(ROW).forEach(openPath);
    }
  }
}
// Runs before the browser draws the change, so new things never show for a moment.
new MutationObserver((changes) => {
  markPanels();
  for (const { addedNodes } of changes) for (const n of addedNodes) {
    if (n.nodeType !== 1 || !n.isConnected) continue;
    if (n.matches(ROW)) openPath(n); else n.querySelectorAll(ROW).forEach(openPath);
  }
}).observe(document, { childList: true, subtree: true });

// What one hover shows: the outermost row, or else one of the blurred blocks around the rows.
function unitOf(el) {
  let row = el.closest(ROW);
  for (let up; (up = row?.parentElement.closest(ROW)); ) row = up;
  if (row) return row;
  for (let e = el; e.parentElement; e = e.parentElement) if (!e.hasAttribute('data-shield-path') && e.parentElement.matches(`${AREA}, ${VIEWER}, [data-shield-path]`)) return e;
  return null;
}
let shown = null;
function show(unit) {
  if (unit === shown) return;
  shown?.removeAttribute('data-shield-show');
  (shown = unit)?.setAttribute('data-shield-show', '');
}
addEventListener('pointerover', ({ target: el }) => {
  const unit = el instanceof Element ? unitOf(el) : null;
  // A message's row is as wide as the whole chat, so there it has to be the bubble itself, or a button or photo beside it.
  show(unit && unit.querySelector(BUBBLE) && !el.closest(`${BUBBLE}, button, [role="button"], img`) ? null : unit);
}, true);
document.addEventListener('pointerleave', () => show(null)); // out of the window

const apply = (off) => { if (off) document.documentElement.dataset.shield = 'off'; else delete document.documentElement.dataset.shield; };
chrome.storage.local.get('off').then((s) => apply(s.off));
chrome.storage.onChanged.addListener((c) => c.off && apply(c.off.newValue));
