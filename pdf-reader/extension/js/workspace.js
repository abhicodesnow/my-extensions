// Everything around the page when you edit: the ribbon, the tools, comments, properties, attached files, and the jobs that work on
// the whole document.
import { COLOURS, KINDS, hexOf, topOf } from './marks.js';
import { isShape, textWidth } from './shapes.js';
import { Thumbs, parseRange, rangeText } from './organize.js';
import { newSignature, removeSignature, signatures } from './sign.js';
import { bodySize, csv, pagePicture, pageText, readPage, tablesOf, zip } from './convert.js';
import { showCompare } from './compare.js';
import { words } from './text.js';

const $ = (id) => document.getElementById(id), el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const mb = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
const SMALLER = { '': 'As it is', print: 'Print (200 dpi)', email: 'Email (150 dpi)', screen: 'Screen (96 dpi)' }, PRESET = { print: { dpi: 200, quality: 82 }, email: { dpi: 150, quality: 70 }, screen: { dpi: 96, quality: 58 } };
const STAMPS = { APPROVED: '#1a8a3c', REVIEWED: '#2f6fed', REVISED: '#c76a00' };
const TOOLS = [
  ['Mark up', [['select', 'cursor', 'Select (V)'], ['mark', 'marker', 'Highlight'], ['underline', 'under', 'Underline'], ['strike', 'strike', 'Strike out'], ['squiggly', 'squiggle', 'Squiggly'], ['ink', 'pen', 'Draw (D)'], ['line', 'line', 'Line'], ['arrow', 'arrow', 'Arrow'], ['rect', 'rect', 'Rectangle'], ['ellipse', 'ellipse', 'Ellipse'], ['callout', 'callout', 'Callout'], ['note', 'note', 'Note (N)']]],
  ['Change the page', [['edit', 'textedit', 'Edit text'], ['text', 'text', 'Add text (X)'], ['image', 'image', 'Picture'], ['redact', 'redact', 'Redact']]],
  ['Fill and sign', [['fill', 'form', 'Fill in'], ['check', 'check', 'Tick'], ['cross', 'x', 'Cross'], ['date', 'date', 'Date'], ['sign', 'sign', 'New signature']], 'signs'],
  ['Stamps', [['APPROVED', '', 'Approved'], ['REVIEWED', '', 'Reviewed'], ['REVISED', '', 'Revised']], '', 'stamps'],
  ['Measure', [['distance', 'ruler', 'Distance'], ['perimeter', 'poly', 'Perimeter'], ['area', 'area', 'Area'], ['calibrate', 'scale', 'Set scale']]],
  ['Pages', [['organize', 'grid', 'Organize pages (G)'], ['numbers', 'number', 'Numbers, headers, watermark'], ['split', 'cut', 'Extract or split']], '', 'rows'],
  ['Whole document', [['ocr', 'scan', 'Make a scan searchable'], ['compress', 'shrink', 'Make smaller'], ['protect', 'lock', 'Add a password or limits'], ['unlock', 'unlock', 'Remove password and limits'], ['compare', 'compare', 'Compare with another PDF'], ['export', 'export', 'Export as pictures, text, tables']], '', 'rows'],
];
const ICONS = { ...Object.fromEntries(TOOLS.flatMap(([, l]) => l.map(([n, i]) => [n, i]))), stamp: 'stamp', measure: 'ruler' };
// Which settings each tool, or a markup it made, has use for
const LINE = ['hex', 'width', 'opacity'], WORDS = ['hex', 'size', 'font', 'opacity'], USES = { mark: ['hex', 'opacity'], underline: ['hex', 'opacity'], strike: ['hex', 'opacity'], squiggly: ['hex', 'opacity'], note: ['hex'], ink: LINE, line: LINE, arrow: LINE, rect: [...LINE, 'fill'], ellipse: [...LINE, 'fill'], callout: ['hex', 'width', 'size', 'font', 'opacity'], text: WORDS, fill: WORDS, check: LINE, cross: LINE, distance: LINE, perimeter: LINE, area: LINE, measure: LINE, image: ['opacity'], stamp: ['hex', 'opacity'] };

export class Workspace {
  constructor(app) {
    this.app = app; const { tools, session, marks } = app;
    const all = el('div', { className: 'all' }); $('tools').append(all);
    for (const [title, list, extra, look = ''] of TOOLS) { const box = el('div', { className: `tiles ${look}` }); for (const [name, icon, label] of list) { const b = el('button', { name, title: label }, el('span', { textContent: label.replace(/ \(.\)$/, '') })); if (icon) b.dataset.icon = icon; if (STAMPS[name]) b.style.setProperty('--c', STAMPS[name]); if (look !== 'rows') b.ariaPressed = 'false'; box.append(b); } all.append(el('h3', { textContent: title }), box); if (extra) all.append(el('div', { id: extra })); }
    $('tools').append(this.stylePanel(), el('button', { id: 'burn', className: 'primary', hidden: true, onclick: () => this.redact(true) })); app.drawIcons($('tools'));
    $('tools').addEventListener('click', (e) => { const b = e.target.closest('.tiles button'); if (b) this.run(b.name); });
    $('bar').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this.run(b.name); });
    this.strip = new Thumbs(app, $('pages'), { width: 128, onOpen: (n) => { app.leave(app.active); app.active.goTo({ page: n }); } }); $('pages').classList.add('strip');
    this.grid = new Thumbs(app, $('grid'), { width: 172, onOpen: (n, enter) => { if (enter) { this.organize(false); app.active.goTo({ page: n }); } }, onPick: (p) => { if (document.activeElement !== $('range')) $('range').value = rangeText(p); $('organizer').querySelector('output').textContent = p.length ? `${p.length} picked` : `${app.pdf?.numPages ?? 0} pages`; for (const n of ['left', 'right', 'copy', 'remove', 'extract']) $('organizer').querySelector(`[name=${n}]`).disabled = !p.length; } });
    $('grid').addEventListener('dblclick', (e) => { const c = e.target.closest('.thumb'); if (c) { this.organize(false); app.active.goTo({ page: +c.dataset.n }); } });
    $('range').addEventListener('input', () => { const p = parseRange($('range').value, app.pdf.numPages); $('range').classList.toggle('wrong', !p && !!$('range').value.trim()); if (p || !$('range').value.trim()) this.grid.pick(p ?? []); });
    $('organizer').querySelector('header').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const g = this.grid; ({ left: () => g.turn(-90), right: () => g.turn(90), copy: () => g.copy(), remove: () => g.remove(), blank: () => this.insert('blank'), lined: () => this.insert('lined'), grid: () => this.insert('grid'), file: () => this.addFile(), extract: () => this.extract(g.pages), numbers: () => this.numbers(g.pages), split: () => this.split(g.pages), export: () => this.exportAs(g.pages), undo: () => session.undo(), redo: () => session.redo(), done: () => this.organize(false) })[b.name]?.(); });
    const f = $('filters'); for (const [k, v] of Object.entries(KINDS)) f.elements.kind.append(new Option(v, k)); f.addEventListener('input', () => this.comments()); f.addEventListener('submit', (e) => e.preventDefault());
    $('files').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b?.name === 'attach') this.pickFile('', async (file) => { await app.edit('attach', { add: { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) } }, 'Attach a file'); this.files(); }); else if (b?.name === 'detach') app.edit('attach', { remove: b.dataset.file }, 'Remove a file').then(() => this.files()); else if (b?.dataset.file) session.ask('file', { name: b.dataset.file }).then((d) => d && app.save(new Blob([d]), b.dataset.file)); });
    marks.draw = marks.draw.bind(marks); this.signs();
  }
  open(on = !document.body.classList.contains('work')) {
    const spots = this.app.panes().map((p) => p.spot()); document.body.classList.toggle('work', on); localStorage.work = on ? 1 : ''; this.app.press('edit', on);
    if (on) { this.app.side('pages', true); this.app.side('tools', true); } else { this.app.tools.drop(); this.app.side('pages', false); this.app.side('tools', false); }
    this.app.panes().forEach((p, i) => p.goTo({ ...spots[i], left: null })); this.refresh();
  }

  // --- One name, one thing to do
  run(name) {
    const { app } = this, { tools, session } = app, tool = (n) => tools.pick(n);
    if (STAMPS[name]) { const now = new Date(), sub = `${now.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`; return tools.pick('place', { kind: 'stamp', text: name, sub, hex: STAMPS[name], w: 170, h: 52, opacity: undefined }); }
    const jobs = {
      select: () => tools.pick(null), note: () => app.placing(true), date: () => { const text = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }), size = 11; tools.pick('place', { kind: 'text', text, size, font: 'sans', hex: '#1d2026', w: textWidth(text, size) + 5, h: size * 1.35, opacity: undefined }); },
      sign: async () => { const s = await newSignature(app); if (s) { await this.signs(); this.place(s); } }, image: () => this.pickFile('image/*', (f) => this.picture(f)), organize: () => this.organize(true), numbers: () => this.numbers(), split: () => this.split(), ocr: () => this.searchable(), compress: () => this.saveAs({ smaller: 'email' }), protect: () => this.saveAs({ lock: true }), unlock: () => this.unlock(), compare: () => this.pickFile('.pdf,application/pdf', (f) => this.compare(f)), export: () => this.exportAs(),
      undo: () => session.undo(), redo: () => session.redo(), save: () => app.saveNow(), replace: () => app.replaceNow(), saveas: () => this.saveAs(), left: () => app.side('pages'), right: () => app.side('tools'), leave: () => this.open(false),
    };
    return jobs[name] ? jobs[name]() : tool(name);
  }
  // After any change of tool, selection or document
  refresh() {
    const { app } = this, { tools, session } = app, on = tools.tool ?? 'select';
    for (const b of document.querySelectorAll('#tools .tiles:not(.rows) button, #bar .quick button')) b.ariaPressed = b.name === on || (on === 'place' && b.name === tools.payload?.text);
    for (const [n, list] of [['undo', session.done], ['redo', session.undone]]) for (const b of document.querySelectorAll(`#bar [name=${n}], #organizer [name=${n}]`)) { b.disabled = !list.length; b.title = `${n === 'undo' ? 'Undo' : 'Redo'}${list.length ? `: ${list.at(-1).what}` : ''} (Ctrl+${n === 'undo' ? 'Z' : 'Y'})`; }
    $('name').textContent = app.title; $('name').title = session.edited ? 'Not saved yet' : app.title; $('name').classList.toggle('dirty', session.unsaved);
    const n = app.marks.list.filter((m) => m.kind === 'redact').length; $('burn').hidden = !n; $('burn').textContent = `Remove ${n} marked ${n === 1 ? 'area' : 'areas'} for good`; this.showStyle();
  }
  documentChanged(map) { if ($('organizer').hidden) this.grid.stale = true; this.strip.show(map); this.grid.show(map); this.infoFor = null; if (!$('files').hidden) this.files(); if (!$('properties').hidden) this.properties(); this.refresh(); }
  shown(tab) { ({ pages: () => this.strip.show(this.strip.stale ? undefined : Array.from({ length: this.app.pdf?.numPages ?? 0 }, (_, i) => i + 1)), files: () => this.files(), properties: () => this.properties(), highlights: () => this.comments() })[tab]?.(); }

  // --- Colour, thickness and size, for the next markup or the selected one
  stylePanel() {
    const p = el('div', { id: 'style' }); p.innerHTML = `<h3></h3><div class="swatches"></div><label class="own" title="Any colour"><input type="color" aria-label="Any colour"></label><label>Thickness<input type="range" name="width" min="0.5" max="12" step="0.5"></label><label>Text size<input type="number" name="size" min="4" max="96" step="0.5"></label><label>Font<select name="font"><option value="sans">Sans</option><option value="sans-bold">Sans bold</option><option value="serif">Serif</option><option value="serif-bold">Serif bold</option><option value="mono">Mono</option></select></label><label>Opacity<input type="range" name="opacity" min="0.1" max="1" step="0.05"></label><label class="tick"><input type="checkbox" name="fill">Fill shapes</label>`;
    for (const c of ['#e5484d', '#f08c00', '#ffd84d', '#1a8a3c', '#2f6fed', '#8a4fff', '#1d2026']) { const b = el('button', { className: 'swatch', ariaLabel: `Colour ${c}` }); b.dataset.c = c; b.style.setProperty('--c', c); p.querySelector('.swatches').append(b); }
    p.addEventListener('click', (e) => { const c = e.target.dataset?.c; if (c) this.app.tools.setStyle({ hex: c }); this.refresh(); });
    p.addEventListener('input', (e) => { const t = e.target; if (t.type === 'color') this.app.tools.setStyle({ hex: t.value }); else if (t.name === 'fill') this.app.tools.setStyle({ fill: t.checked }); else if (t.value) this.app.tools.setStyle({ [t.name]: t.name === 'font' ? t.value : +t.value }); }); return p;
  }
  showStyle() {
    const p = $('style'), m = this.app.tools.current, tool = this.app.tools.tool, uses = USES[m?.kind ?? tool] ?? []; p.hidden = !uses.length; if (p.hidden) return; // nothing to set: no settings
    p.firstChild.textContent = m ? KINDS[m.kind] : TOOLS.flatMap(([, l]) => l).find(([n]) => n === tool)?.[2].replace(/ \(.\)$/, ''); for (const e of p.querySelectorAll('.swatches, .own')) e.hidden = !uses.includes('hex'); for (const e of p.querySelectorAll('[name]')) e.closest('label').hidden = !uses.includes(e.name);
    const s = { ...this.app.tools.style, ...(m ? { hex: hexOf(m), fill: !!m.fill, ...Object.fromEntries(['width', 'size', 'font', 'opacity'].filter((k) => m[k] != null).map((k) => [k, m[k]])) } : {}) }; p.querySelectorAll('.swatch').forEach((b) => (b.ariaPressed = b.dataset.c === s.hex)); p.querySelector('[type=color]').value = s.hex; for (const i of p.querySelectorAll('[name]')) if (i !== document.activeElement) i.type === 'checkbox' ? (i.checked = s.fill) : (i.value = s[i.name]); }

  // --- Signatures
  async signs() { const list = await signatures(); $('signs').replaceChildren(...list.map((s) => { const i = el('img', { src: s.png, alt: s.initials ? 'Your initials' : 'Your signature' }), b = el('button', { title: 'Click, then click on the page' }, i), x = el('button', { className: 'gone', title: 'Delete this signature' }); b.onclick = () => this.place(s); x.dataset.icon = 'x'; x.onclick = async () => { await removeSignature(s.id); this.signs(); }; return el('div', { className: 'sig' }, b, x); })); this.app.drawIcons($('signs')); }
  place(s) { const w = s.initials ? 54 : 150; this.app.tools.pick('place', { kind: 'image', sign: true, png: s.png, w: Math.min(w, 46 * s.ratio), h: Math.min(w, 46 * s.ratio) / s.ratio, opacity: undefined }); }
  async picture(file, at) {
    let image; try { image = await createImageBitmap(file); } catch { return this.app.toast('That picture didn’t open'); }
    const k = Math.min(1, 2400 / Math.max(image.width, image.height)), c = el('canvas', { width: Math.round(image.width * k), height: Math.round(image.height * k) }); c.getContext('2d').drawImage(image, 0, 0, c.width, c.height);
    const w = Math.min(220, image.width * 0.75), m = { kind: 'image', png: c.toDataURL(file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png', 0.92), w, h: (w * image.height) / image.width, opacity: undefined }; if (!at) return this.app.tools.pick('place', m);
    const { w: _, h, ...rest } = m, t = this.app.tools, [x, y] = t.px(at), s = at.view.viewport.scale; t.add(t.make(at, { ...rest, box: t.boxAt(at.view, x - (w * s) / 2, y - (h * s) / 2, w, h) }), at.pane, true);
  }
  pickFile(accept, done, multiple = false) { const i = el('input', { type: 'file', accept, multiple }); i.onchange = () => i.files.length && done(multiple ? [...i.files] : i.files[0]); this.lastPicker = i; i.click(); }

  // --- Pages
  organize(on) { if (!this.app.pdf) return; $('organizer').hidden = !on; document.body.classList.toggle('organizing', on); if (on) { this.app.tools.drop(); this.app.marks.close(); this.grid.show(this.grid.stale ? undefined : Array.from({ length: this.app.pdf.numPages }, (_, i) => i + 1)); this.grid.pick([]); this.grid.cards[this.app.active.viewer.currentPageNumber - 1]?.scrollIntoView({ block: 'center' }); $('grid').focus(); } else this.app.active.scroller.focus({ preventScroll: true }); this.refresh(); }
  async insert(paper) { const at = this.grid.pages.at(-1) ?? this.app.pdf.numPages; await this.app.edit('insert', { at, papers: [paper] }, `Insert ${paper} page`); this.grid.pick([at + 1]); }
  addFile() { this.pickFile('.pdf,application/pdf,image/png,image/jpeg', (f) => this.insertFiles(f, this.grid.pages.at(-1) ?? this.app.pdf.numPages), true); }
  async insertFiles(list, at) {
    const files = []; for (const f of list) { const pdf = /pdf/.test(f.type) || /\.pdf$/i.test(f.name); if (!pdf && !/^image\/(png|jpeg)$/.test(f.type)) { this.app.toast(`${f.name} isn’t a PDF, PNG or JPG`); continue; } files.push({ type: pdf ? 'pdf' : 'image', bytes: new Uint8Array(await f.arrayBuffer()), name: f.name }); } if (!files.length) return;
    for (;;) { try { const r = await this.app.edit('insert', { at, files }, files.length > 1 ? `Insert ${files.length} files` : `Insert ${files[0].name}`, true); this.grid.pick(Array.from({ length: r.added }, (_, i) => at + i + 1)); return; } catch (e) { if (e.message !== 'password') return this.app.toast(`That file didn’t open: ${e.message}`, { ms: 5000 }); const p = await this.app.ask('That PDF has a password', 'Password', 'password'); if (p == null) return; for (const f of files) f.password = p; } }
  }
  range(text) { return text.trim() ? parseRange(text, this.app.pdf.numPages) : Array.from({ length: this.app.pdf.numPages }, (_, i) => i + 1); }
  async pagesForm(title, fields, ok, picked = []) { // a form with a line for the pages; asks again if they make no sense
    let v = { pages: rangeText(picked) }; for (;;) { v = await this.app.form(title, [...fields.filter((f) => f.first), { name: 'pages', label: 'Pages', placeholder: `All ${this.app.pdf.numPages}, or 1-3, 7`, value: v.pages }, ...fields.filter((f) => !f.first)].map((f) => ({ ...f, value: v[f.name] ?? f.value })), ok); if (!v) return null; const list = this.range(v.pages); if (list) return { ...v, list }; this.app.toast('Write pages like 1-3, 7, 10-12'); }
  }
  async numbers(picked) {
    const v = await this.pagesForm('Page numbers, headers and watermark', [
      { name: 'numbers', wide: true, label: 'Page numbers', type: 'select', options: { '': 'None', '|Page {page} of {pages}': 'Page 3 of 24, centre', '|{page}': '3, centre', '||{page}': '3, right', '|{roman}': 'iii, centre' }, value: '|Page {page} of {pages}' },
      { name: 'header', group: 'Header and footer', label: 'Header', placeholder: 'left | centre | right' }, { name: 'footer', label: 'Footer', placeholder: 'left | centre | right', note: '{date}, {page}, {pages} and {bates} are filled in' },
      { name: 'prefix', group: 'Bates numbers', label: 'Prefix', placeholder: 'ACME' }, { name: 'start', label: 'Start from', type: 'number', min: 0, placeholder: 'none', note: 'Counts up over the pages, bottom right' },
      { name: 'mark', group: 'Watermark', wide: true, label: 'Words', placeholder: 'DRAFT, CONFIDENTIAL…', list: ['DRAFT', 'CONFIDENTIAL', 'COPY', 'SAMPLE'] }, { name: 'angle', label: 'Angle', type: 'number', value: 45, min: -90, max: 90 }, { name: 'opacity', label: 'Strength', type: 'range', min: 0.05, max: 0.6, step: 0.05, value: 0.15 },
    ], 'Add', picked); if (!v) return;
    const three = (t) => { const p = t.split('|').map((s) => s.trim()); return p.length === 1 ? ['', p[0], ''] : [p[0], p[1] ?? '', p[2] ?? '']; }, join = (a, b) => a.map((t, i) => [t, b[i]].filter(Boolean).join('   ')), bates = v.start !== '' || v.prefix ? ['', '', `${v.prefix}{bates}`] : ['', '', ''], args = { pages: v.list, header: three(v.header), footer: join(join(three(v.footer), three(v.numbers)), bates), start: +v.start || 1, watermark: v.mark.trim() ? { text: v.mark.trim(), angle: +v.angle, opacity: +v.opacity } : null };
    if (!args.watermark && ![...args.header, ...args.footer].some(Boolean)) return; await this.app.edit('stamp', args, 'Numbers and watermark');
  }
  async extract(picked) { if (!picked.length) return this.app.toast('Pick some pages first'); await this.redact(); const bytes = await this.app.busy('Extracting…', () => this.app.session.export({ pages: picked })); this.app.save(new Blob([bytes], { type: 'application/pdf' }), `${this.app.name()} p${rangeText(picked).replace(/, /g, ',').slice(0, 40)}.pdf`); }
  async split(picked = []) {
    const top = this.app.sections(), v = await this.app.form('Extract or split', [{ name: 'how', wide: true, label: 'Make', type: 'select', options: { pages: 'One PDF from some pages', every: 'A PDF of every few pages', ...(top.length > 1 ? { marks: `A PDF for each of the ${top.length} top headings` } : {}) } }, { name: 'pages', label: 'Pages (one PDF)', value: rangeText(picked), placeholder: '1-3, 7, 10-12' }, { name: 'n', label: 'Pages in each (every few)', type: 'number', min: 1, value: 10 }], 'Save'); if (!v) return;
    const total = this.app.pdf.numPages; if (v.how === 'pages') { const l = v.pages.trim() && parseRange(v.pages, total); return l ? this.extract(l) : this.app.toast('Write pages like 1-3, 7, 10-12'); }
    const starts = v.how === 'every' ? Array.from({ length: Math.ceil(total / Math.max(1, +v.n)) }, (_, i) => ({ page: i * Math.max(1, +v.n) + 1 })) : top.filter((s, i) => !i || s.page > top[i - 1].page), parts = starts.map((s, i) => ({ ...s, to: (starts[i + 1]?.page ?? total + 1) - 1 })); if (parts[0].page > 1) parts.unshift({ page: 1, to: parts[0].page - 1, title: 'Start' });
    await this.redact(); const files = await this.app.busy('Splitting…', async (tell) => { const out = []; for (const [i, p] of parts.entries()) { tell(`Splitting… ${i + 1} of ${parts.length}`); out.push({ name: `${String(i + 1).padStart(2, '0')} ${(p.title ?? `pages ${p.page}-${p.to}`).replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 70)}.pdf`, data: await this.app.session.export({ pages: Array.from({ length: p.to - p.page + 1 }, (_, k) => p.page + k) }) }); } return out; }); this.app.save(await zip(files), `${this.app.name()} split.zip`); this.app.toast(`${files.length} PDFs, in one .zip`);
  }

  // --- Taking marked areas out for good
  async redact(ask) {
    const { app } = this, { marks } = app, boxes = marks.list.filter((m) => m.kind === 'redact'); if (!boxes.length) return true;
    if (ask && !(await app.dialog('Remove these areas for good?', `Words, pictures and lines under ${boxes.length === 1 ? 'the marked area' : `the ${boxes.length} marked areas`} are taken out of the PDF, along with comments on them. You can undo it until you close this tab. The original file isn’t touched.`, [['Remove', () => true], ['Cancel', null]]))) return false;
    const { bounds } = await import('./shapes.js'), under = (m) => boxes.some((b) => { const [p, q] = [bounds(b), bounds(m)]; return b.page === m.page && p[0] < q[2] && p[2] > q[0] && p[1] < q[3] && p[3] > q[1]; }), gone = new Set();
    for (const b of boxes) for (const i of await words(app.pdf, b.page)) if (i.x < b.box[2] && i.x + i.w > b.box[0] && i.y < b.box[3] && i.y + i.h * 0.7 > b.box[1]) for (const w of i.str.match(/[\p{L}\p{N}]{4,}/gu) ?? []) gone.add(w.toLowerCase());
    marks.list = marks.list.filter((m) => m.kind !== 'redact' && !under(m)); await app.edit('redact', { boxes: boxes.map(({ page, box }) => ({ page, box })) }, 'Redact');
    const info = await app.pdf.getMetadata().then((m) => Object.values(m.info).filter((v) => typeof v === 'string').join(' '), () => ''), rest = `${info} ${((await app.pdf.getOutline()) ?? []).flatMap(function all(o) { return [o.title, ...o.items.flatMap(all)]; }).join(' ')}`.toLowerCase(), left = [...gone].filter((w) => rest.includes(w));
    app.toast(left.length ? `Removed. But the PDF’s title or bookmarks still say: ${left.slice(0, 4).join(', ')}` : `Removed for good: ${boxes.length} ${boxes.length === 1 ? 'area' : 'areas'}`, { ms: left.length ? 12000 : 3000 }); return true;
  }

  // --- Whole document
  async searchable() {
    const { app } = this, pdf = app.pdf, need = []; for (let n = 1; n <= pdf.numPages; n++) if ((await words(pdf, n)).reduce((s, i) => s + i.str.trim().length, 0) < 12) need.push(n);
    if (!need.length) return app.toast('Every page already has text you can search and copy'); let stop = false; const pages = [], t0 = Date.now();
    for (const [i, n] of need.entries()) { const each = i ? (Date.now() - t0) / i : 0; app.toast(`Reading page ${i + 1} of ${need.length}…`, { ms: 6e5, detail: i ? `About ${Math.ceil((each * (need.length - i)) / 1000)} seconds left` : 'On this computer, English text', actions: [['Stop', () => { stop = true; app.toast('Stopping…'); }]] }); const w = await readPage(pdf, n); if (app.pdf !== pdf) return; if (stop) break; if (w.length) pages.push({ page: n, words: w }); }
    if (!pages.length) return app.toast(stop ? 'Stopped. Nothing was changed' : 'No text was found on the scanned pages'); await app.edit('layer', { pages }, 'Make searchable'); app.toast(`${pages.length} ${pages.length === 1 ? 'page' : 'pages'} can now be searched and copied. Save to keep it`, { ms: 5000 });
  }
  async saveAs({ smaller = '', lock = false } = {}) {
    const { app } = this, v = await this.pagesForm(lock ? 'Protect and save' : 'Save a copy', [
      { name: 'name', first: true, label: 'Name', value: app.file.replace(/\.pdf$/i, '') }, { name: 'comments', label: 'Your markups', type: 'select', options: { live: 'Stay editable comments', flat: 'Become part of the page' } }, { name: 'smaller', label: 'Size', type: 'select', options: SMALLER, value: smaller },
      { name: 'user', group: 'Password and limits', label: 'Password to open', type: 'password', placeholder: 'None', focus: lock }, { name: 'owner', label: 'Password to change limits', type: 'password', placeholder: 'Made up if left empty' }, ...['print', 'edit', 'copy'].map((k) => ({ name: k, wide: true, label: { print: 'Don’t allow printing', edit: 'Don’t allow changes', copy: 'Don’t allow copying' }[k], type: 'checkbox', note: k === 'copy' ? 'Most PDF apps respect these limits, but they aren’t real protection. The password to open is.' : undefined })),
    ], 'Save'); if (!v) return;
    const before = app.pdf.contentLength || (await app.pdf.getData()).length; await this.redact();
    try { const bytes = await app.busy(v.smaller ? 'Making it smaller…' : 'Saving…', () => app.session.export({ flat: v.comments === 'flat', pages: v.pages.trim() ? v.list : undefined, smaller: PRESET[v.smaller], protect: { user: v.user, owner: v.owner, deny: ['print', 'edit', 'copy'].filter((k) => v[k]) } })); app.save(new Blob([bytes], { type: 'application/pdf' }), `${v.name.trim() || 'PDF'}.pdf`); if (!v.pages.trim()) app.session.unsaved = false; this.refresh(); app.toast(v.smaller ? `${mb(before)} → ${mb(bytes.length)}` : `Saved · ${mb(bytes.length)}`, { ms: 5000 }); } catch (e) { app.toast(e.message, { ms: 5000 }); }
  }
  async unlock() { const { app } = this, p = await app.pdf.getPermissions().catch(() => null), was = p || app.session.password; await this.redact(); const bytes = await app.busy('Saving…', () => app.session.export()); app.save(new Blob([bytes], { type: 'application/pdf' }), `${app.name()} (open).pdf`); app.toast(was ? 'Saved a copy without a password or limits' : 'This PDF had no limits. Saved a copy anyway', { ms: 4000 }); }
  async compare(file) { const { app } = this; try { const two = await app.load({ data: new Uint8Array(await file.arrayBuffer()) }); await showCompare(app, app.pdf, two, [app.title, file.name]); } catch (e) { app.toast(`That PDF didn’t open: ${e.message}`, { ms: 5000 }); } }
  async exportAs(picked) {
    const { app } = this, v = await this.pagesForm('Export as…', [{ name: 'as', wide: true, label: 'As', type: 'select', options: { png: 'PNG pictures (300 dpi)', jpg: 'JPG pictures (300 dpi)', txt: 'Plain text', md: 'Markdown', csv: 'Tables (CSV)' } }], 'Export', picked); if (!v) return; await this.redact(); const name = app.name(), pic = v.as === 'png' || v.as === 'jpg';
    const out = await app.busy('Exporting…', async (tell) => {
      const files = [], pdf = pic && app.marks.list.length ? await app.load({ data: await app.session.export({ flat: true }) }) : app.pdf, body = v.as === 'md' ? await bodySize(pdf) : 0; // pictures show your markups too
      for (const [i, n] of v.list.entries()) { tell(`Exporting… ${i + 1} of ${v.list.length}`); if (pic) files.push({ name: `${name} p${n}.${v.as}`, data: (await pagePicture(pdf, n, v.as === 'png' ? 'image/png' : 'image/jpeg')).blob }); else if (v.as === 'csv') tablesOf(await words(pdf, n)).forEach((t, k) => files.push({ name: `${name} p${n} table ${k + 1}.csv`, data: `\ufeff${csv(t.grid)}` })); else files.push(await pageText(pdf, n, v.as === 'md', body)); }
      if (pdf !== app.pdf) pdf.loadingTask.destroy(); return v.as === 'txt' || v.as === 'md' ? [{ name: `${name}.${v.as}`, data: files.join('\n\n') }] : files;
    });
    if (!out.length) return app.toast('No tables were found on those pages'); if (out.length === 1) app.save(new Blob([out[0].data]), out[0].name); else app.save(await zip(out), `${name} ${v.as === 'csv' ? 'tables' : 'pages'}.zip`); app.toast(out.length > 1 ? `${out.length} files, in one .zip` : 'Exported');
  }

  // --- Right: comments
  async comments() {
    const { app } = this, { marks } = app, f = $('filters').elements, all = marks.sorted(), q = f.q.value.trim().toLowerCase(), fits = (m) => (!q || `${m.text ?? ''} ${m.note ?? ''} ${m.label ?? ''}`.toLowerCase().includes(q)) && (!f.kind.value || m.kind === f.kind.value) && (!f.colour.value || hexOf(m) === f.colour.value) && (!f.page.value || m.page === +f.page.value) && (!f.open.checked || !m.resolved);
    for (const [s, list, label, name] of [[f.colour, [...new Set(all.map(hexOf))], 'Colour', (c) => Object.entries(COLOURS).find(([, v]) => v === c)?.[0] ?? c], [f.page, [...new Set(all.map((m) => m.page))], 'Page', (p) => `Page ${p}`]]) { const was = s.value; s.replaceChildren(new Option(label, ''), ...list.map((c) => new Option(name(c), c))); s.value = list.map(String).includes(was) ? was : ''; }
    $('filters').hidden = all.length < 2 && !q; const mine = all.filter(fits); let page = 0;
    const box = $('highlights').querySelector('.list'), none = (t) => el('p', { className: 'empty', textContent: t });
    box.replaceChildren(...(mine.length ? mine.flatMap((m) => {
      const b = el('button', { className: 'item' }), out = [], shape = isShape(m), tick = el('input', { type: 'checkbox', checked: !!m.resolved, title: 'Resolved' }); tick.ariaLabel = 'Resolved'; b.dataset.id = m.id; b.dataset.icon = ICONS[m.kind]; b.style.setProperty('--c', hexOf(m)); b.append(el('small', { textContent: m.kind === 'measure' ? `${KINDS[m.kind]} · ${m.label}` : KINDS[m.kind] }), el('p', { textContent: shape && !['text', 'callout', 'stamp'].includes(m.kind) ? '' : (m.text ?? (m.note || 'Empty note')) }));
      if (m.note && m.kind !== 'note') b.append(el('em', { textContent: m.note }));
      b.addEventListener('click', () => { app.leave(app.active); app.unlock(); app.active.goTo({ page: m.page, top: topOf(m) }, 160); if (shape) app.tools.select(m, app.active); });
      tick.addEventListener('change', () => { const k = marks.list.find((x) => x.id === m.id); k.resolved = tick.checked || undefined; marks.changed('Resolve'); });
      if (m.page !== page) out.push(el('h3', { textContent: `Page ${(page = m.page)}` })); return [...out, el('div', { className: `line${m.resolved ? ' done' : ''}` }, b, tick)];
    }) : [all.length ? none('Nothing fits these filters.') : el('div', { className: 'empty big' }, el('b', { textContent: 'No comments yet' }), el('p', { textContent: 'Select some text to highlight it, or press N for a note. Everything you add gathers here.' }))])); box.querySelector('.big')?.setAttribute('data-icon', 'callout'); app.drawIcons(box); $('highlights').querySelector('footer').hidden = !all.length; if ($('highlights').hidden) return;
    const pdf = app.pdf; if (!pdf) return; if (this.annotsOf !== pdf) { this.annotsOf = pdf; this.annots = []; for (let n = 1; n <= pdf.numPages; n++) { if (app.pdf !== pdf) return; for (const a of await (await pdf.getPage(n)).getAnnotations()) if (/^(Highlight|Underline|StrikeOut|Squiggly|Ink|Square|Circle|Line|PolyLine|Polygon|FreeText|Text|Stamp|Caret)$/.test(a.subtype)) this.annots.push({ n, kind: a.subtype, text: a.contentsObj?.str ?? '' }); } } // comments that came with the file
    box.querySelector('.theirs')?.remove(); if (this.annots.length) box.append(el('section', { className: 'theirs' }, el('h3', { textContent: `Already in the file: ${this.annots.length}` }), ...(this.annots.some((a) => !/^(Stamp|Caret|PolyLine|Polygon)$/.test(a.kind)) ? [el('button', { className: 'primary', textContent: 'Edit these too', onclick: () => this.adopt() })] : []), ...this.annots.slice(0, 300).map((a) => el('button', { className: 'item', onclick: () => { app.leave(app.active); app.active.goTo({ page: a.n }); } }, el('small', { textContent: `Page ${a.n} · ${a.kind}` }), el('p', { textContent: a.text })))));
  }
  async adopt() { await this.app.edit('take', {}, 'Edit the file’s comments'); await this.fillWords(); this.app.marks.refresh(); this.app.session.now = this.app.session.snapshot(); }
  async fillWords() { for (const m of this.app.marks.list) if (m.rects && !m.text) m.text = (await words(this.app.pdf, m.page)).filter((i) => m.rects.some(([a, b, c, d]) => i.x + i.w / 2 > Math.min(a, c) && i.x + i.w / 2 < Math.max(a, c) && i.y + i.h / 3 > Math.min(b, d) && i.y + i.h / 3 < Math.max(b, d))).map((i) => i.str).join(' ').replace(/\s+/g, ' ').trim(); }

  // --- Properties and attached files
  async info() { const pdf = this.app.pdf; if (this.infoFor !== pdf) { this.facts = await this.app.session.ask('info'); this.infoFor = pdf; } return this.facts; }
  async properties() {
    const { app } = this, box = $('properties'); if (!app.pdf) return; box.replaceChildren(el('p', { className: 'empty', textContent: 'Looking…' })); const i = await this.info(), size = (await app.pdf.getDownloadInfo()).length, when = (s) => { const m = s?.match(/(\d{4})(\d\d)(\d\d)(\d\d)?(\d\d)?/); return m ? new Date(+m[1], m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : ''; };
    const form = el('form', { onsubmit: (e) => { e.preventDefault(); app.edit('meta', { info: Object.fromEntries(new FormData(form)) }, 'Properties'); } }); for (const k of ['Title', 'Author', 'Subject', 'Keywords']) form.append(el('label', {}, k, el('input', { name: k, value: i.meta[k] }))); form.append(el('button', { textContent: 'Apply' }));
    const paper = (w, h) => { const n = [['A4', 595, 842], ['A3', 842, 1191], ['A5', 420, 595], ['Letter', 612, 792], ['Legal', 612, 1008]].find(([, a, b]) => (Math.abs(a - w) < 4 && Math.abs(b - h) < 4) || (Math.abs(a - h) < 4 && Math.abs(b - w) < 4)); return `${n ? `${n[0]} · ` : ''}${Math.round((w * 25.4) / 72)} × ${Math.round((h * 25.4) / 72)} mm`; };
    const dl = el('dl'); for (const [k, v] of [['Pages', app.pdf.numPages], ['Size', mb(size)], ['PDF version', i.version], ['Made with', [i.meta.Creator, i.meta.Producer].filter(Boolean).join(', ')], ['Created', when(i.meta.CreationDate)], ['Changed', when(i.meta.ModDate)]]) if (v) dl.append(el('dt', { textContent: k }), el('dd', { textContent: v }));
    box.replaceChildren(dl, el('h3', { textContent: 'Page size' }), ...i.sizes.map((s) => el('p', { textContent: `${paper(s.w, s.h)}${i.sizes.length > 1 ? `  (${s.n} ${s.n === 1 ? 'page' : 'pages'})` : ''}` })), el('h3', { textContent: 'Description' }), form, el('details', {}, el('summary', { textContent: `Fonts (${i.fonts.length})` }), ...i.fonts.map((f) => el('p', { textContent: f.name }, el('small', { textContent: ` ${f.type}${f.embedded ? '' : ', not embedded'}` })))));
  }
  async files() { const box = $('files'); if (!this.app.pdf) return; const { files } = await this.info(); box.replaceChildren(...(files.length ? files.map((f) => { const a = el('button', { title: 'Save this file' }, el('span', { textContent: f.name }), el('small', { textContent: mb(f.size) })), x = el('button', { name: 'detach', title: 'Remove' }); a.dataset.file = x.dataset.file = f.name; x.dataset.icon = 'trash'; return el('div', { className: 'file' }, a, x); }) : [el('div', { className: 'empty big' }, el('b', { textContent: 'No attached files' }), el('p', { textContent: 'A PDF can carry other files inside it, like a spreadsheet or the original document.' }))]), el('button', { name: 'attach', className: 'primary', textContent: 'Attach a file' })); this.app.drawIcons(box); }
}
