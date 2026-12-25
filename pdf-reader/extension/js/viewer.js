// Ties the reader together: opening files, the pill, themes, zoom, columns, split view, your place, and the keyboard.
import * as pdfjs from '../pdfjs/pdf.min.mjs';
import * as crop from './crop.js';
import * as text from './text.js';
import * as columns from './columns.js';
import { drawIcons } from './icons.js';
import { get, keyOf, set } from './store.js';
import { Marks, hexOf } from './marks.js';
import { outlineOf } from './outline.js';
import { Pane } from './pane.js';
import { Peek, place } from './peek.js';
import { Rail } from './rail.js';
import { Snap } from './snap.js';
import { THEMES, isDark, protectPage } from './theme.js';
import { redirect, upload } from './drive.js';
import { Session } from './session.js';
import { Tools } from './tools.js';
import { Workspace } from './workspace.js';
import { isShape } from './shapes.js';
import { tips } from './tips.js';
import { pathOf, replaceFile, sha } from './replace.js';

pdfjs.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL('pdfjs/pdf.worker.min.mjs');
const $ = (id) => document.getElementById(id), root = document.documentElement, pill = $('pill'), stage = $('stage');
const UNIT = 96 / 72; // screen pixels per PDF point at 100%
// The address is passed on as it is, unescaped, because the browser's redirect rule can't escape it.
const source = location.search.startsWith('?file=') ? location.search.slice(6) + (/^#(page|nameddest|zoom|view|search)=/.test(location.hash) ? '' : location.hash) : '';

const app = {
  pdf: null, key: null, title: '', first: null, second: null, active: null, lock: null, stack: [],
  panes: () => [app.first, app.second].filter(Boolean),
  theme: () => root.dataset.theme,
  name: () => (app.title || 'PDF').replace(/\.pdf$/i, '').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 90),
  // Plain keys do things only when you aren't typing.
  plain: (e) => app.pdf && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest?.('input, textarea, select, dialog, [contenteditable]'),
  leave(pane) { app.stack.push({ pane, spot: pane.spot() }); if (app.stack.length > 50) app.stack.shift(); pill.elements_back.hidden = false; },
  marksChanged() { app.panes().forEach((p) => p.rail?.soon()); work?.comments(); work?.refresh(); },
  historyChanged() { work?.refresh(); }, toolChanged() { work?.refresh(); },
  hexOf, drawIcons,
  save(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); },
  toast, dialog: (...a) => dialog(...a), ask: (...a) => ask(...a), form, busy, load, reopen, edit, side: (...a) => side(...a), press: (...a) => press(...a), unlock: (...a) => unlock(...a), placing: (...a) => placing(...a), formsChanged,
  saveNow: () => download(), replaceNow: () => replace(), insertFiles: (...a) => work.insertFiles(...a), sections: () => sections.filter((x) => x.level === 0 && x.page),
};
let work = null;
pill.elements_back = pill.querySelector('[name=back]');
globalThis.reader = app; // for the tests
const session = (app.session = new Session(app)), tools = (app.tools = new Tools(app)), marks = (app.marks = new Marks(app)), peek = (app.peek = new Peek(app)), snap = (app.snap = new Snap(app));
work = app.work = new Workspace(app);
drawIcons(); tips();

// ---------------------------------------------------------------- Opening
async function openPdf(options, name) {
  if (session.unsaved && !(await dialog('Leave your changes?', 'The changes to this PDF aren’t saved yet.', [['Leave them', () => true], ['Stay', null]]))) return;
  await close();
  $('home').hidden = true; $('progress').hidden = false;
  const task = begin(options);
  task.onProgress = ({ loaded, total }) => { $('progress').style.width = `${total ? Math.min(100, (loaded / total) * 100) : 30}%`; if (total && loaded >= total) setTimeout(() => ($('progress').hidden = true), 400); };
  let password = ''; task.onPassword = async (answer, reason) => { const p = (password = await ask(reason === 2 ? 'That password didn’t open it' : 'This PDF has a password', 'Password', 'password')); if (p == null) { task.destroy(); fail(new Error('A password is needed to open this PDF.')); } else answer(p); };
  let pdf;
  try { pdf = await task.promise; } catch (e) { if (!/destroyed/i.test(e.message)) fail(e); return; }
  let { info } = await pdf.getMetadata().catch(() => ({ info: {} })), found; const own_ = info?.Custom?.get?.('CleanReader'); session.password = password ?? '';
  if (options.url && pathOf(source)) { session.disk = await sha(await pdf.getData()); session.limits = !!(await pdf.getPermissions().catch(() => null)); } // to know the file again before replacing it
  if (own_) try { // a file saved from here: its comments come back as they were, ready to edit
    app.pdf = pdf; const { marks: list } = await session.adopt(); found = { list }; const was = pdf; pdf = await load({ data: session.bytes.slice() }); was.loadingTask.destroy();
  } catch (e) { console.warn(e); session.bytes = null; found = null; }
  app.pdf = pdf; text.reset(); columns.reset(); crop.install(pdf);
  const file = name ?? readable(source.split(/[?#]/)[0].split('/').pop() || 'PDF').replace(/\+/g, ' '), own = info?.Title?.trim();
  app.title = own && own.length > 3 && !/^(untitled|microsoft word|document\d*$|.*\.(docx?|tex|dvi|indd|pptx?)$)/i.test(own) ? own : file;
  document.title = app.title; app.file = /\.pdf$/i.test(file) ? file : `${app.name()}.pdf`;
  const [from, copy] = own_?.split(':') ?? []; app.key = copy ? `${from.slice(0, 20)}-${copy}` : await keyOf(pdf); // a copy saved from here has its own marks, but starts where you were
  const saved = await get(`place:${app.key}`, null) ?? (from ? await get(`place:${from}`, {}) : {}), view = saved.view ?? {}; app.view = view; if (found && from) found.pins = (await get(`marks:${from}`, {})).pins ?? []; const asked = new URLSearchParams(location.hash.slice(1));
  if (saved.crop) { await crop.set(pdf, true).catch(console.error); press('crop', true); }
  app.first = await addPane(asked.get('page') ? { page: +asked.get('page') } : saved.first ?? {});
  app.active = app.first;
  if (saved.split) await splitView(true, saved.second ?? saved.first, saved.ratio);
  $('total').textContent = `/ ${pdf.numPages}`; onMove();
  await marks.load(app.key, found ?? {}); await tools.load(app.key); session.start(); work.fillWords().then(() => work.comments()); showView();
  if (asked.get('nameddest')) app.first.links.goToDestination(asked.get('nameddest'));
  if (saved.first && saved.first.page > 1 && !asked.get('page')) toast(`Back on page ${saved.first.page}`, { ms: 2200 });
  document.body.classList.add('ready'); app.first.scroller.focus({ preventScroll: true });
  remember();
  requestIdleCallback(() => showOutline().catch(console.error), { timeout: 1500 });
  if (localStorage.work) work.open(true); work.documentChanged();
}
function readable(s) { try { return decodeURIComponent(s); } catch { return s; } }
function begin(options) {
  const at = (dir) => chrome.runtime.getURL(`pdfjs/${dir}/`);
  return pdfjs.getDocument({ ...options, withCredentials: true, cMapUrl: at('cmaps'), cMapPacked: true, standardFontDataUrl: at('standard_fonts'), wasmUrl: at('wasm'), iccUrl: at('iccs'), isEvalSupported: false, fontExtraProperties: true }); // the last one: font names, to know bold headings
}
async function load(options) { const t = begin(options); t.onPassword = async (answer, reason) => { const p = await ask(reason === 2 ? 'That password didn’t open it' : 'That PDF has a password', 'Password', 'password'); if (p == null) t.destroy(); else answer(p); }; return t.promise; }
// Shows a new version of the document, where you were in the old one.
async function reopen(bytes, map) {
  const old = app.pdf, was = app.panes().map((p) => p.spot()), trimmed = crop.isOn(), pdf = await load({ data: bytes.slice() });
  unlock(false); peek.close(); tools.guide(null); app.pdf = pdf; text.reset(); columns.reset(); crop.install(pdf); if (trimmed) await crop.set(pdf, true).catch(console.error);
  const now = (n) => { const i = map ? map.indexOf(n) : n - 1; return i >= 0 ? i + 1 : Math.min(n, pdf.numPages); };
  app.stack = app.stack.map((s) => ({ ...s, spot: { ...s.spot, page: now(s.spot.page) } })); $('total').textContent = `/ ${pdf.numPages}`;
  await Promise.all(app.panes().map((p, i) => p.load(pdf, { ...was[i], page: now(was[i].page) }))); await old.loadingTask.destroy();
  onMove(); work.documentChanged(map); showOutline().catch(console.error);
}
// One change to the document. Says so if it can't be done, and leaves everything as it was.
async function edit(op, args, label, tellErrors) {
  try { return await busy(null, () => session.run(op, args, label)); } catch (e) { if (tellErrors) throw e; console.warn(e); toast(`That didn’t work: ${e.message}`, { ms: 5000 }); return {}; }
}
async function busy(message, job) { // says what it's doing if it takes a moment
  const say = (m) => toast(m, { ms: 6e5 }), soon = message ? 0 : setTimeout(() => say('Working…'), 700); if (message) say(message); document.body.classList.add('busy');
  try { return await job(say); } finally { clearTimeout(soon); document.body.classList.remove('busy'); if (/…$/.test($('toast').textContent)) $('toast').hidden = true; }
}
function formsChanged() { for (const p of app.panes()) { for (const v of p.viewer.getCachedPageViews()) v.reset(); p.viewer.update(); } }
function fail(e) {
  console.error(e); $('progress').hidden = true;
  const missing = /missing|404/i.test(e.message + e.name);
  dialog(missing ? 'This PDF isn’t there' : 'This PDF didn’t open', source.startsWith('file:') && !missing ? 'If it’s a file on your computer, turn on “Allow access to file URLs” for this extension.' : e.message, [['Open in the browser’s own viewer', () => native()], ['Close', null]]);
}
async function close() {
  await savePlace(); if (marks.saving) await marks.save(); tools.drop(); session.reset(); marks.close(); app.work.organize(false);
  app.panes().forEach((p) => p.close()); stage.replaceChildren();
  Object.assign(app, { first: null, second: null, active: null, lock: null, stack: [], key: null }); marks.name = null; marks.list = []; marks.pins = [];
  await app.pdf?.loadingTask.destroy(); app.pdf = null; $('outline').replaceChildren();
}
const native = () => chrome.runtime.sendMessage({ native: source });

async function addPane(spot) {
  const pane = new Pane(stage, { onLeave: app.leave, onUse });
  pane.rail = new Rail(pane, { pins: () => marks.pins, onJump: (p, pin) => { app.leave(p); unlock(); p.goTo(pin, 40); }, onRemove: (i) => { marks.pins.splice(i, 1); marks.changed(); } });
  pane.bus.on('pagerendered', ({ pageNumber }) => { const view = pane.view(pageNumber); if (view) { protectPage(view, app.theme()); marks.draw(view, pageNumber); } }); // not the event's own source: zoomed in, that's only the extra-sharp part
  pane.bus.on('updateviewarea', () => { if (pane === app.active) onMove(); later(); });
  pane.bus.on('scalechanging', () => { if (pane === app.active) onMove(); });
  pane.bus.on('updatefindmatchescount', (e) => count(pane, e.matchesCount)); pane.bus.on('updatefindcontrolstate', (e) => count(pane, e.matchesCount, e.state));
  pane.bus.on('pagesinit', () => crop.guard(pane));
  pane.scroller.addEventListener('scroll', onScroll, { passive: true });
  pane.scroller.addEventListener('dblclick', (e) => onDouble(pane, e));
  pane.scroller.addEventListener('click', (e) => onClick(pane, e), true);
  for (const type of ['input', 'change']) pane.el.addEventListener(type, (e) => { if (e.target.closest('.annotationLayer')) session.record('Fill in form'); });
  peek.watch(pane); pane.shape = app.view;
  await pane.load(app.pdf, spot);
  return pane;
}
function onUse(pane) { if (app.active === pane) return; app.active = pane; app.panes().forEach((p) => p.el.classList.toggle('active', p === pane)); onMove(); }

// ---------------------------------------------------------------- Your place
let saving = 0;
const later = () => { saving ||= setTimeout(savePlace, 500); };
async function savePlace() {
  clearTimeout(saving); saving = 0;
  if (!app.key || !app.first?.ready || session.edited) return; // pages may have moved: the original's place stays
  const back = app.lock?.pane === app.first ? app.lock.scale : null; // a column zoom is a passing thing; keep the zoom from before it
  const first = app.first.spot(); if (back != null) { first.scale = back; first.left = null; }
  await set(`place:${app.key}`, { first, second: app.second?.ready ? app.second.spot() : undefined, split: !!app.second, ratio: app.ratio, crop: crop.isOn(), view: app.view });
}
async function remember() { // the list on the start page
  if (!source) return;
  const list = (await get('recent', [])).filter((r) => r.url !== source); list.unshift({ url: source, title: app.title }); await set('recent', list.slice(0, 12));
}
addEventListener('pagehide', savePlace); document.addEventListener('visibilitychange', () => document.hidden && savePlace());

// ---------------------------------------------------------------- The pill
let moved = 0, pointer = { x: 0, y: 0 };
function onMove() {
  const p = app.active; if (!p?.pdf || !p.viewer.pagesCount) return;
  if (document.activeElement !== $('page')) $('page').value = p.viewer.currentPageNumber;
  $('zoom').textContent = `${Math.round(p.viewer.currentScale * 100)}%`; here(p.viewer.currentPageNumber); work.strip.here(p.viewer.currentPageNumber);
}
// It fades while you scroll, and comes back when you move the mouse or reach for it.
function onScroll() { const now = performance.now(); if (app.pdf && document.body.classList.contains('ready') && !app.panes().some((p) => p.zooming?.busy)) { moved = now; pill.classList.add('away'); closeMenus(); } }
const showPill = () => pill.classList.remove('away');
addEventListener('pointermove', (e) => { const far = Math.hypot(e.clientX - pointer.x, e.clientY - pointer.y); if (far < 4) return; pointer = { x: e.clientX, y: e.clientY }; if (performance.now() - moved > 350) showPill(); }, { passive: true });
pill.addEventListener('pointerenter', showPill);
const press = (name, on) => pill.querySelector(`[name=${name}]`).setAttribute('aria-pressed', on);

const actions = {
  back, edit: () => work.open(), outline: () => side('outline'), in: () => zoom(1.15), out: () => zoom(1 / 1.15), fit, crop: toggleCrop, theme: (b) => menu($('themes'), b), split: () => splitView(!app.second), pin,
  note: () => placing(!marks.placing), snap: () => { snap.ready(true, true); toast('Drag over what you want to copy', { ms: 2500 }); }, find: openFind, more: (b) => menu($('more'), b),
};
pill.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && app.pdf) actions[b.name]?.(b); });
$('page').addEventListener('focus', () => $('page').select());
$('page').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const n = parseInt($('page').value); if (n) { app.leave(app.active); unlock(); app.active.goTo({ page: Math.min(n, app.pdf.numPages) }); } $('page').blur(); app.active.scroller.focus({ preventScroll: true }); } });
$('page').addEventListener('blur', onMove);

function menu(el, by) { const open = el.hidden; closeMenus(); el.hidden = !open; if (open) { const r = by.getBoundingClientRect(); el.style.left = `${Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, r.left + r.width / 2 - el.offsetWidth / 2))}px`; } }
function setView(change) { app.view = { ...app.view, ...change }; unlock(false); for (const p of app.panes()) p.layout(app.view); showView(); later(); }
function showView() { for (const [n, on] of [['one', !app.view.spread], ['two', app.view.spread === 1], ['cover', app.view.spread === 2], ['single', !!app.view.single]]) $('more').querySelector(`[name=${n}]`).ariaChecked = on; }
function closeMenus() { $('themes').hidden = $('more').hidden = true; }
addEventListener('pointerdown', (e) => { if (!e.target.closest('.menu, #pill')) closeMenus(); });
$('more').addEventListener('click', (e) => { const n = e.target.closest('button')?.name; if (!n) return; closeMenus(); ({ download, replace, saveas: () => work.saveAs(), comments: () => side('highlights', true), one: () => setView({ spread: 0 }), two: () => setView({ spread: 1 }), cover: () => setView({ spread: 2 }), single: () => setView({ single: !app.view.single }), print, native, open: () => $('home').querySelector('input').click(), keys })[n]?.(); });

for (const [name, label] of Object.entries(THEMES)) { const b = document.createElement('button'), dot = document.createElement('span'); b.dataset.set = name; b.role = 'menuitemradio'; dot.className = 'dot'; dot.textContent = 'A'; const [bg, fg] = { light: ['#fff', '#222'], paper: ['#f4f1e9', '#333'], sepia: ['#f3e6cb', '#40331f'], dark: ['#212121', '#ddd'], oled: ['#000', '#ddd'] }[name]; dot.style.cssText = `background:${bg};color:${fg}`; b.append(dot, label); $('themes').append(b); }
$('themes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setTheme(b.dataset.set); });
function setTheme(name) {
  root.dataset.theme = localStorage.theme = name;
  $('themes').querySelectorAll('button').forEach((b) => { b.ariaChecked = b.dataset.set === name; });
  for (const p of app.panes()) { for (const v of p.viewer.getCachedPageViews()) if (v.canvas) protectPage(v, name); p.rail.soon(); }
}
setTheme(app.theme() in THEMES ? app.theme() : 'light');
addEventListener('storage', (e) => e.key === 'theme' && e.newValue !== app.theme() && setTheme(e.newValue));

// ---------------------------------------------------------------- Zoom, margins, columns
function zoom(by) { const p = app.active; if (!p) return; unlock(false); const spot = p.spot(); p.viewer.currentScale = Math.min(8, Math.max(0.2, p.viewer.currentScale * by)); p.goTo({ ...spot, left: null }); centre(p); }
function fit() { const p = app.active; if (!p) return; unlock(false); const spot = p.spot(); p.viewer.currentScaleValue = p.viewer.currentScaleValue === 'page-width' ? 'page-fit' : 'page-width'; p.goTo({ ...spot, left: null }); }
function centre(p) { const s = p.scroller; s.scrollLeft = (s.scrollWidth - s.clientWidth) / 2; }

async function toggleCrop() {
  if (app.cropping) return; app.cropping = true;
  const on = !crop.isOn(); unlock(false);
  try {
    const spots = app.panes().map((p) => p.spot()), left = await crop.set(app.pdf, on);
    if (on && left > 0.97) { await crop.set(app.pdf, false); toast('There are no margins worth trimming here'); return; }
    if (on) app.before = app.panes().map((p) => spots[app.panes().indexOf(p)].scale);
    for (const [i, p] of app.panes().entries()) await p.load(app.pdf, { ...spots[i], left: null, scale: on ? 'page-width' : app.before?.[i] ?? 'auto' });
    press('crop', on); if (on) toast(`Margins trimmed: everything is ${Math.round((1 / left - 1) * 100)}% larger`, { ms: 2200 });
  } finally { app.cropping = false; later(); }
}

// Double-click a column to fill the window with it; again (or Esc) to go back. C, or Space at its end, goes to the next one.
async function onDouble(pane, e) {
  const at = pane.pointAt(e.clientX, e.clientY); if (!at) return;
  const cols = await columns.columnsOf(app.pdf, at.page); if (cols.length < 2 && !app.lock) return; // one column: a double click selects a word, as always
  getSelection().removeAllRanges(); marks.palette.hidden = true;
  const i = nearest(cols, at.x);
  if (app.lock && (cols.length < 2 || (app.lock.page === at.page && app.lock.i === i))) return unlock();
  lockTo(pane, at.page, i, { top: at.y, dy: e.clientY - pane.scroller.getBoundingClientRect().top });
}
const nearest = (cols, x) => cols.map((c, i) => [Math.max(c.x0 - x, x - c.x1, 0), i]).sort((a, b) => a[0] - b[0])[0][1];
async function lockTo(pane, page, i, { top, dy } = {}) {
  const cols = await columns.columnsOf(app.pdf, page), c = cols[i]; if (!c) return;
  const side = 26, scale = Math.min(5, (pane.scroller.clientWidth - 2 * side) / ((c.x1 - c.x0) * UNIT)), before = app.lock ?? { scale: pane.spot().scale };
  app.lock = { pane, page, i, scale: before.scale }; pane.el.classList.add('locked');
  // On a wide screen a narrow column would become enormous; then it's centred instead of filling everything.
  const s = Math.min(scale, Math.max(2.4, pane.viewer.currentScale)), dx = (pane.scroller.clientWidth - (c.x1 - c.x0) * UNIT * s) / 2;
  await pane.zoomTo(s, { page, left: c.x0, top: top ?? c.top }, dx, dy ?? 22);
  later();
}
function unlock(restore = true) {
  const l = app.lock; if (!l) return; app.lock = null; l.pane.el.classList.remove('locked');
  if (!restore) return; const spot = l.pane.spot(l.pane.scroller.clientHeight / 3);
  if (isNaN(l.scale)) l.pane.viewer.currentScaleValue = l.scale; else l.pane.viewer.currentScale = l.scale;
  l.pane.goTo({ page: spot.page, top: spot.top, left: null }, l.pane.scroller.clientHeight / 3); centre(l.pane);
}
async function nextColumn(step = 1) {
  const pane = app.active; let page, i;
  if (app.lock) ({ page, i } = app.lock); else { page = pane.viewer.currentPageNumber; i = -1; if (step < 0) i = 99; }
  let cols = await columns.columnsOf(app.pdf, page);
  if (i === 99) i = cols.length;
  i += step;
  while (i < 0 || i >= cols.length) { page += step; if (page < 1 || page > app.pdf.numPages) return toast(step > 0 ? 'That was the last column' : 'That’s the first column', { ms: 1500 }); cols = await columns.columnsOf(app.pdf, page); i = step > 0 ? 0 : cols.length - 1; if (!cols.length) i = step > 0 ? 0 : -1; }
  await lockTo(pane, page, i);
}
async function space(back) {
  const { pane, page, i } = app.lock, c = (await columns.columnsOf(app.pdf, page))[i], box = pane.scroller.getBoundingClientRect(), view = pane.view(page), r = view.div.getBoundingClientRect();
  const y = (v) => r.top - box.top + view.viewport.convertToViewportPoint(0, v)[1], left = back ? 22 - y(c.top) : y(c.bottom) - box.height + 30;
  if (left < 12) return nextColumn(back ? -1 : 1);
  pane.scroller.scrollBy({ top: (back ? -1 : 1) * Math.min(left, box.height * 0.85), behavior: 'smooth' });
}

// ---------------------------------------------------------------- Split view
async function splitView(on, spot, ratio = app.ratio ?? 0.5) {
  if (on === !!app.second || !app.pdf) return;
  unlock(false);
  if (!on) {
    const keep = app.active, at = keep.spot(); app.second.close(); app.second = null; stage.querySelector('.divider').remove(); stage.classList.remove('split'); app.first.el.style.flex = '';
    app.stack = app.stack.filter((s) => s.pane === app.first); app.active = app.first; if (keep !== app.first) app.first.goTo({ ...at, left: null });
  } else {
    const at = spot ?? app.first.spot(), divider = document.createElement('div'); divider.className = 'divider'; divider.role = 'separator'; divider.tabIndex = 0; divider.ariaLabel = 'Drag to resize';
    stage.append(divider); stage.classList.add('split'); app.ratio = ratio; size(ratio);
    app.second = await addPane({ ...at, left: null, scale: at.scale && spot ? at.scale : 'page-width' }); size(ratio); if (!spot) app.first.viewer.currentScaleValue = 'page-width';
    divider.addEventListener('pointerdown', (e) => { divider.setPointerCapture(e.pointerId); const move = (m) => size((m.clientX - stage.getBoundingClientRect().left) / stage.clientWidth); divider.addEventListener('pointermove', move); divider.addEventListener('pointerup', () => { divider.removeEventListener('pointermove', move); later(); }, { once: true }); });
    divider.addEventListener('keydown', (e) => { if (/Arrow(Left|Right)/.test(e.key)) { e.stopPropagation(); size(app.ratio + (e.key === 'ArrowLeft' ? -0.03 : 0.03)); later(); } });
    app.active = null; onUse(app.second); marks.refresh();
  }
  press('split', on); onMove(); later();
}
function size(r) { app.ratio = Math.min(0.8, Math.max(0.2, r)); if (app.first) app.first.el.style.flex = `${app.ratio} 1 0`; if (app.second) app.second.el.style.flex = `${1 - app.ratio} 1 0`; }

// ---------------------------------------------------------------- Pins, going back, notes
function pin() {
  const p = app.active, at = p.spot(8), near = marks.pins.findIndex((q) => q.page === at.page && Math.abs(p.fraction(q.page, q.top) - p.fraction(at.page, at.top)) * p.scroller.scrollHeight < 60);
  if (near >= 0) { marks.pins.splice(near, 1); toast('Pin removed', { ms: 1200 }); }
  else { const used = new Set(marks.pins.map((q) => q.colour)); let c = [0, 1, 2, 3, 4].find((n) => !used.has(n)) ?? marks.pins.length % 5; marks.pins.push({ page: at.page, top: Math.round(at.top), colour: c }); marks.pins.sort((a, b) => a.page - b.page || b.top - a.top); toast(`Pinned page ${at.page}`, { ms: 1200 }); }
  marks.changed();
}
function hopPin(step) {
  const p = app.active, now = p.fraction(p.spot(42).page, p.spot(42).top), at = marks.pins.map((q) => [p.fraction(q.page, q.top), q]);
  const next = step > 0 ? at.find(([f]) => f > now + 1e-4) ?? at[0] : at.findLast(([f]) => f < now - 1e-4) ?? at.at(-1);
  if (next) { app.leave(p); unlock(); p.goTo(next[1], 40); }
}
function back() { const s = app.stack.pop(); if (!s) return; unlock(false); s.pane.goTo(s.spot); pill.elements_back.hidden = !app.stack.length; }
function placing(on) { marks.placing = on; document.body.classList.toggle('placing', on); press('note', on); if (on) toast('Click where the note should go', { ms: 2500 }); }
function onClick(pane, e) {
  const s = e.target.closest('.sticky'); if (s) { e.stopPropagation(); const m = marks.list.find((x) => x.id === s.dataset.id); if (isShape(m)) tools.select(m, pane); return marks.edit(m, pane); }
  const at = pane.pointAt(e.clientX, e.clientY); if (!at) return;
  if (marks.placing) { e.preventDefault(); e.stopPropagation(); placing(false); return marks.sticky(pane, at); }
  if (e.target.closest('a, button, input, select, textarea') || !getSelection().isCollapsed) return;
  const m = marks.hit(at); if (!m || !isShape(m)) tools.select(null); else tools.select(m, pane);
  if (m) setTimeout(() => getSelection().isCollapsed && !document.querySelector('.editor') && marks.edit(m, pane), 180);
}

// ---------------------------------------------------------------- Side panel
const roomy = matchMedia('(min-width: 1001px)'); roomy.addEventListener('change', () => { if (!roomy.matches && $('side').classList.contains('open') && $('right').classList.contains('open')) side('pages', false); }); // both panels only fit beside the page in a wide window
function side(tab, open) {
  const box = $(tab).closest('aside'), docked = document.body.classList.contains('work'); open ??= !box.classList.contains('open') || (!docked && $(tab).hidden);
  box.classList.toggle('open', open); box.inert = !open; document.querySelector(`#bar [name=${box.id === 'side' ? 'left' : 'right'}]`).ariaPressed = open; if (open && (!docked || !roomy.matches)) { const other = box.id === 'side' ? $('right') : $('side'); other.classList.remove('open'); other.inert = true; document.querySelector(`#bar [name=${other.id === 'side' ? 'left' : 'right'}]`).ariaPressed = false; }
  for (const b of box.querySelectorAll('[role=tab]')) { const on = b.dataset.tab === tab; b.ariaSelected = on; $(b.dataset.tab).hidden = !on; }
  if (open) { $('outline').querySelector('.here')?.scrollIntoView({ block: 'center' }); work.shown(tab); }
}
for (const box of [$('side'), $('right')]) box.querySelector('header').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b?.name === 'close') side(box.querySelector('[aria-selected=true]').dataset.tab, false); else if (b) side(b.dataset.tab, true); });
let sections = [];
async function showOutline() {
  const pdf = app.pdf, box = $('outline'); sections = [];
  const cached = session.edited ? null : await get(`outline:${app.key}`);
  if (!cached) box.replaceChildren(empty('Looking for headings…'));
  const { items, own } = cached ?? await outlineOf(pdf, (p) => { if (app.pdf === pdf) box.replaceChildren(empty(`Looking for headings… ${Math.round(p * 100)}%`)); });
  if (app.pdf !== pdf) return;
  if (!cached && !own && !session.edited) set(`outline:${app.key}`, { items, own }); // working it out reads every page, so only once
  const build = (list, level = 0) => { const ul = document.createElement('ul'); for (const it of list) { const li = document.createElement('li'), b = document.createElement('button'), t = document.createElement('span'), n = document.createElement('small'); t.textContent = it.title; b.append(t, n); li.append(b);
    const s = { b, page: it.page, top: it.top, level, title: it.title }; sections.push(s); if (it.items.length) li.append(build(it.items, level + 1)); ul.append(li); const show = () => { n.textContent = s.page ?? ''; };
    if (it.dest) place(pdf, it.dest).then((p) => { if (p) { Object.assign(s, p); show(); } }).catch(() => {}); else show();
    b.addEventListener('click', () => { if (it.url) return window.open(it.url, '_blank', 'noopener'); if (!s.page) return; app.leave(app.active); unlock(); app.active.goTo({ page: s.page, top: s.top }, 14); if (innerWidth < 900) side('outline', false); }); } return ul; };
  box.replaceChildren(items.length ? build(items) : empty('No headings found in this PDF.'));
  box.dataset.own = own;
}
const empty = (t) => { const p = document.createElement('p'); p.className = 'empty'; p.textContent = t; return p; };
function here(page) { const now = sections.findLast((s) => s.page && s.page <= page); for (const s of sections) s.b.classList.toggle('here', s === now); }

$('highlights').querySelector('footer').addEventListener('click', async (e) => {
  const n = e.target.name; if (!n) return; if (!marks.list.length) return toast('Nothing to export yet');
  const md = marks.markdown(app.title, source), name = `${app.name()} – highlights.md`;
  if (n === 'md') app.save(new Blob([md], { type: 'text/markdown' }), name);
  else if (n === 'copy') { await navigator.clipboard.writeText(md); toast('Copied as Markdown'); }
  else toDrive(name, md);
});
async function toDrive(name, md) {
  toast('Saving to Google Drive…', { ms: 60000 });
  try {
    const link = await upload(name, md);
    if (link !== 'setup') return toast('Saved to Google Drive', { ms: 7000, actions: [['Open', () => window.open(link, '_blank', 'noopener')]] });
    toast('', { ms: 1 });
    const id = await ask('Connect Google Drive', 'Client ID', 'text', ['Use the same Client ID as your Downloads to Drive extension. In Google Cloud Console, open that client and add this address under “Authorised redirect URIs” first:', redirect()]);
    if (id?.trim()) { await set('driveClient', id.trim()); toDrive(name, md); }
  } catch (err) { toast(err.message, { ms: 8000, actions: [['Change Client ID', async () => { await chrome.storage.local.remove('driveClient'); toDrive(name, md); }]] }); }
}

// ---------------------------------------------------------------- Search
const findBar = $('find'), q = findBar.elements.q;
function openFind() { findBar.hidden = false; const s = String(getSelection()).trim(); if (s && s.length < 80) q.value = s; q.focus(); q.select(); if (q.value) search(''); }
function closeFind() { findBar.hidden = true; app.panes().forEach((p) => p.bus.dispatch('findbarclose', { source: p })); app.active?.scroller.focus({ preventScroll: true }); }
function search(type, back = false) {
  const p = app.active; if (!p) return; if (type === '') app.leave(p); unlock(false);
  p.bus.dispatch('find', { source: p, type, query: q.value, caseSensitive: findBar.elements.case.ariaPressed === 'true', entireWord: false, highlightAll: true, findPrevious: back, matchDiacritics: false });
}
function count(pane, { current = 0, total = 0 } = {}, state) { if (pane !== app.active) return; findBar.classList.toggle('none', state === 1); findBar.querySelector('output').textContent = !q.value ? '' : state === 1 ? 'Not found' : total ? `${current} of ${total}` : ''; }
let typing; q.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => (q.value ? search('') : (app.active.bus.dispatch('findbarclose', { source: app }), count(app.active))), 180); });
q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); search('again', e.shiftKey); } });
findBar.addEventListener('submit', (e) => e.preventDefault());
findBar.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.name === 'case') { b.ariaPressed = b.ariaPressed !== 'true'; search(''); } else if (b.name === 'close') closeFind(); else search('again', b.name === 'prev'); });

// ---------------------------------------------------------------- Keyboard
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if ($('dialog').open) return;
  if (k === 'escape') { if (!$('organizer').hidden) { work.organize(false); } else if (!marks.card.hidden) marks.close(); else if (tools.drop()) { /* put down */ } else if (marks.placing) placing(false); else if (snap.sticky) snap.ready(false); else if (!peek.el.hidden) peek.close(); else if (!$('themes').hidden || !$('more').hidden) closeMenus(); else if (!findBar.hidden) closeFind(); else if (app.lock) unlock(); else if (!document.body.classList.contains('work')) for (const b of [$('side'), $('right')]) if (b.classList.contains('open')) side(b.querySelector('[aria-selected=true]').dataset.tab, false); return; }
  if (!app.pdf) return;
  if (mod && !$('organizer').hidden && /^[ad]$/.test(k) && !e.target.closest('input')) return work.grid.key(e);
  if (mod && !e.altKey) { const typing = e.target.closest?.('input:not([type=checkbox], [type=range]), textarea') && !e.target.closest('.annotationLayer'), run = { z: typing ? null : () => (e.shiftKey ? session.redo() : session.undo()), y: typing ? null : () => session.redo(), f: openFind, g: () => search('again', e.shiftKey), p: print, s: () => (e.shiftKey ? work.saveAs() : download()), '=': () => zoom(1.15), '+': () => zoom(1.15), '-': () => zoom(1 / 1.15), 0: fit }[k]; if (run) { e.preventDefault(); run(); } return; }
  if (e.altKey && k === 'arrowleft' && app.stack.length) { e.preventDefault(); return back(); }
  if (!$('organizer').hidden && app.plain(e)) return work.grid.key(e);
  if (!app.plain(e) || document.body.classList.contains('comparing')) return;
  if (tools.key(e)) return e.preventDefault();
  const p = app.active, colour = { 1: 'yellow', 2: 'green', 3: 'blue', 4: 'pink', h: marks.colour }[k];
  if (colour && !getSelection().isCollapsed) { e.preventDefault(); marks.highlight(colour); return; }
  if (k === ' ' && !e.target.closest('button')) { if (app.lock) { e.preventDefault(); space(e.shiftKey); } return; }
  const run = { b: back, backspace: back, o: () => side(document.body.classList.contains('work') ? 'pages' : 'outline'), e: () => work.open(), a: () => side('highlights'), g: () => work.organize(true), v: () => tools.pick(null), d: () => tools.pick('ink'), x: () => tools.pick('text'), m: toggleCrop, t: () => { const all = Object.keys(THEMES); setTheme(all[(all.indexOf(app.theme()) + 1) % all.length]); toast(THEMES[app.theme()], { ms: 1000 }); }, c: () => nextColumn(e.shiftKey ? -1 : 1), p: pin, n: () => placing(!marks.placing), '\\': () => splitView(!app.second), '[': () => hopPin(-1), ']': () => hopPin(1), '/': openFind, '?': keys, '+': () => zoom(1.15), '=': () => zoom(1.15), '-': () => zoom(1 / 1.15), 0: fit,
    arrowleft: () => page(-1), arrowright: () => page(1), home: () => { app.leave(p); p.goTo({ page: 1 }); }, end: () => { app.leave(p); p.scroller.scrollTo({ top: p.scroller.scrollHeight, behavior: 'instant' }); } }[k];
  function page(by) { if (p.scroller.scrollWidth > p.scroller.clientWidth + 2 && !app.lock) return p.scroller.scrollBy({ left: by * 60 }); if (app.lock) return nextColumn(by); p.goTo({ page: Math.min(app.pdf.numPages, Math.max(1, p.spot(12).page + by)) }); }
  if (run && !e.repeat || /arrow(left|right)|[+=-]/.test(k) && run) { e.preventDefault(); run(); }
});
function keys() {
  const groups = { Reading: [['T', 'Next theme'], ['M', 'Trim the margins'], ['Double-click', 'Zoom to a column'], ['C', 'Next column'], ['\\', 'Split view'], ['+ − 0', 'Zoom in, out, fit'], ['?', 'This list']], 'Finding your way': [['Ctrl F', 'Search'], ['O', 'Outline and pages'], ['P', 'Pin this place'], ['[ ]', 'Previous, next pin'], ['B', 'Back from a jump']], Marking: [['1 2 3 4', 'Highlight the selection'], ['N', 'Sticky note'], ['A', 'Highlights and comments'], ['Hold S', 'Drag to copy an area']], Editing: [['E', 'All the tools'], ['G', 'Organize pages'], ['V D X', 'Select, draw, add text'], ['Ctrl Z Y', 'Undo, redo'], ['Ctrl S', 'Save'], ['Ctrl Shift S', 'Save with options'], ['Ctrl P', 'Print']] };
  const box = document.createElement('div'); box.className = 'keys'; for (const [name, rows] of Object.entries(groups)) { const g = document.createElement('section'), h = document.createElement('h3'), dl = document.createElement('dl'); h.textContent = name; for (const [k, t] of rows) { const dt = document.createElement('dt'), dd = document.createElement('dd'); dt.append(...(/click|Hold/.test(k) ? [k] : k.split(' ')).map((x) => Object.assign(document.createElement('kbd'), { textContent: x }))); dd.textContent = t; dl.append(dd, dt); } g.append(h, dl); box.append(g); }
  dialog('Keyboard shortcuts', box, [['Close', null]]);
}

// ---------------------------------------------------------------- Files, dialogs, messages
// The file with everything you did in it. If you did nothing, it's the original, byte for byte.
async function finished() { await work.redact(); return session.plain ? app.pdf.getData() : session.export(); }
async function download() {
  try { const data = await busy('Saving…', finished); app.save(new Blob([data], { type: 'application/pdf' }), app.file); session.unsaved = false; work.refresh(); toast('Saved to your downloads', { ms: 2000 }); } catch (e) { console.warn(e); toast(`That didn’t save: ${e.message}`, { ms: 6000 }); }
}
async function replace() {
  const path = session.disk && pathOf(source), name = path?.split('/').pop();
  if (!path) return dialog('There’s no original to replace', /^https?:/i.test(source) ? 'This PDF is open from the web, not from your disk. Save it first, then open the saved file.' : 'The browser doesn’t say where this file is. Open it by double-clicking it in Files, and Replace will work.', [['Save it', () => download()], ['Close', null]]);
  if (session.plain && !session.done.length && !session.replaced) return toast('Nothing has changed yet');
  const removed = marks.list.filter((m) => m.kind === 'redact').length, sure = dialog('Replace the original file?', [`“${name}” will be overwritten with your changes.`, Object.assign(document.createElement('p'), { className: 'warn', textContent: 'This can’t be undone. The old version won’t be in the trash or anywhere else.' }), ...(removed ? [`The ${removed === 1 ? 'area' : `${removed} areas`} marked for redaction will be taken out for good.`] : []), ...(session.limits ? ['Its limits on printing, copying or changes will be gone.'] : [])], [['Replace it', () => 'replace'], ['Save a copy instead', () => 'copy'], ['Cancel', null]]);
  $('dialog').querySelector('.buttons button:last-child').focus(); // so Enter doesn't do it by accident
  const answer = await sure; if (answer === 'copy') return download(); if (!answer) return;
  try {
    const bytes = new Uint8Array(await busy('Replacing…', async () => { await work.redact(); return session.plain ? app.pdf.getData() : session.export(session.password ? { protect: { user: session.password } } : {}); })), r = await busy('Replacing…', () => replaceFile(path, session.disk, bytes));
    if (r.ok) { session.disk = await sha(bytes); session.unsaved = false; session.replaced = true; work.refresh(); return toast(`Replaced ${name}`, { ms: 2500 }); }
    const why = r.missing ? ['Replace isn’t set up yet', 'Run helper/install.sh in the pdf-reader folder once in a terminal, then try again.'] : r.changed ? ['The file has changed', `Something else changed “${name}” after you opened it, so it was left alone. Save your version as a copy.`] : ['That didn’t work', `${r.error}. “${name}” is as it was.`];
    dialog(why[0], why[1], [['Save a copy', () => download()], ['Close', null]]);
  } catch (e) { console.warn(e); toast(`That didn’t work, and the file is as it was: ${e.message}`, { ms: 6000 }); }
}
async function print() { // the browser prints PDFs best itself: hand it the file in a hidden frame
  document.getElementById('printer')?.remove();
  const f = document.createElement('iframe'); f.id = 'printer'; f.style.cssText = 'position:fixed;width:0;height:0;border:0;visibility:hidden'; f.src = URL.createObjectURL(new Blob([await finished()], { type: 'application/pdf' }));
  f.onload = () => setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch { native(); } }, 300); document.body.append(f);
}
function dialog(title, body, buttons) {
  const d = $('dialog'), h = document.createElement('h2'), foot = document.createElement('div'); h.textContent = title; foot.className = 'buttons';
  const parts = [body].flat().map((b) => { if (typeof b !== 'string') return b; const p = document.createElement(/^https:\S+$/.test(b) ? 'code' : 'p'); p.textContent = b; return p; });
  return new Promise((done) => { buttons.forEach(([label, run], i) => { const b = document.createElement('button'); b.textContent = label; if (!i) b.className = 'primary'; b.onclick = () => { d.close(); done(run?.() ?? null); }; foot.append(b); }); d.replaceChildren(h, ...parts, foot); d.oncancel = () => done(null); if (!d.open) d.showModal(); });
}
function ask(title, label, type, notes = []) {
  const input = document.createElement('input'); input.type = type; input.placeholder = input.ariaLabel = label;
  input.onkeydown = (e) => { if (e.key === 'Enter') $('dialog').querySelector('.primary').click(); }; setTimeout(() => input.focus());
  return dialog(title, [...notes, input], [['Continue', () => input.value], ['Cancel', null]]);
}
// A dialog with fields. Gives back { name: value }, or null.
async function form(title, fields, ok) {
  const box = document.createElement('div'); box.className = 'fields';
  for (const f of fields) {
    if (f.group) { const h = document.createElement('h3'); h.className = 'wide'; h.textContent = f.group; box.append(h); }
    const l = document.createElement('label'), i = document.createElement(f.type === 'select' ? 'select' : 'input'); i.name = f.name; if (f.type === 'select') for (const [v, t] of Object.entries(f.options)) i.append(new Option(t, v)); else i.type = f.type ?? 'text';
    for (const k of ['placeholder', 'min', 'max', 'step']) if (f[k] != null) i[k] = f[k]; if (f.type === 'checkbox') i.checked = !!f.value; else if (f.value != null) i.value = f.value; i.autocomplete = f.type === 'password' ? 'new-password' : 'off';
    if (f.list) { const d = document.createElement('datalist'); d.id = `list-${f.name}`; d.append(...f.list.map((v) => new Option(v, v))); i.setAttribute('list', d.id); l.append(d); }
    if (f.type === 'checkbox') { l.className = 'tick'; l.append(i, f.label); } else l.append(f.label, i); if (f.wide || f.name === 'pages' || f.name === 'name') l.classList.add('wide');
    i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('dialog').querySelector('.primary').click(); } }); if (f.focus) setTimeout(() => i.focus()); box.append(l);
    if (f.note) { const n = document.createElement('small'); n.className = 'wide'; n.id = `note-${f.name}`; n.textContent = f.note; i.setAttribute('aria-describedby', n.id); box.append(n); }
  }
  return dialog(title, box, [[ok, () => Object.fromEntries([...box.querySelectorAll('[name]')].map((i) => [i.name, i.type === 'checkbox' ? i.checked : i.value]))], ['Cancel', null]]);
}
let fading;
function toast(message, { ms = 3000, picture, detail, actions = [] } = {}) {
  const t = $('toast'), box = document.createElement('div'), p = document.createElement('p'); p.textContent = message; box.append(p); clearTimeout(fading);
  if (detail) { const d = document.createElement('p'); d.className = 'detail'; d.textContent = detail; box.append(d); }
  for (const [label, run] of actions) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { t.hidden = true; run(); }; box.append(b); }
  t.replaceChildren(...(picture ? [picture] : []), box); t.hidden = false; fading = setTimeout(() => (t.hidden = true), ms);
}

const home = $('home'), chooser = home.querySelector('input'), openFile = async (f) => { if (f) openPdf({ data: new Uint8Array(await f.arrayBuffer()) }, f.name); };
home.querySelector('[name=choose]').onclick = () => chooser.click(); chooser.onchange = () => { openFile(chooser.files[0]); chooser.value = ''; };
addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); document.body.classList.add('dropping'); } });
addEventListener('dragleave', (e) => !e.relatedTarget && document.body.classList.remove('dropping'));
addEventListener('drop', async (e) => { document.body.classList.remove('dropping'); const f = e.dataTransfer.files[0]; if (!f) return; e.preventDefault(); if (!app.pdf) return openFile(f);
  if (/^image\//.test(f.type)) { const at = tools.at(e); return at && work.picture(f, at); } // a logo or picture, dropped where it goes
  const what = await dialog(f.name, 'What should happen with this PDF?', [['Open it', () => 'open'], ['Add its pages at the end', () => 'add'], ['Compare with this one', () => 'compare'], ['Nothing', null]]); if (what === 'open') openFile(f); else if (what === 'add') work.insertFiles([f], app.pdf.numPages); else if (what) work.compare(f); });
async function start() {
  if (/^(https?|file):/i.test(source)) return openPdf({ url: source });
  home.hidden = false; document.title = 'Clean PDF Reader';
  const recent = await get('recent', []); home.querySelector('section').hidden = !recent.length;
  for (const r of recent) { const a = document.createElement('a'), s = document.createElement('span'), w = document.createElement('small'); a.href = `viewer.html?file=${r.url}`; a.dataset.icon = 'file'; s.textContent = r.title; w.textContent = r.url.startsWith('file:') ? readable(r.url).replace(/^file:\/\/(\/home\/[^/]+\/)?/, '').split('/').slice(0, -1).join(' / ') || 'This computer' : new URL(r.url).host; a.title = readable(r.url); a.append(s, w); home.querySelector('.recent').append(a); } drawIcons(home);
}
start();
