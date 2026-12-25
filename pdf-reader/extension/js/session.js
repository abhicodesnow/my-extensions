// The editing session: the document as it is now, undo and redo over everything (pages, markups, form fields), and saving.
import { newId } from './store.js';

let worker = null, calls = new Map(), nextId = 1;
function call(name, args, transfer = []) {
  if (!worker) {
    worker = new Worker(chrome.runtime.getURL('js/engine.js'), { type: 'module' });
    worker.onmessage = ({ data: { id, result, error } }) => { const c = calls.get(id); calls.delete(id); error ? c.no(new Error(error)) : c.ok(result); };
    worker.onerror = (e) => { worker = null; for (const c of calls.values()) c.no(new Error(e.message || 'The editor stopped')); calls.clear(); };
  }
  return new Promise((ok, no) => { calls.set(nextId, { ok, no }); worker.postMessage({ id: nextId++, name, args }, transfer); });
}
export const pngBytes = (url) => Uint8Array.from(atob(url.split(',')[1]), (c) => c.charCodeAt(0));

const ours = (m) => { const k = m.kind === 'highlight' ? { ...m, kind: 'mark' } : { ...m }; if (k.png) { let s = ''; for (let i = 0; i < k.png.length; i += 32768) s += String.fromCharCode(...k.png.subarray(i, i + 32768)); k.png = `data:image/${k.png[0] === 0xff ? 'jpeg' : 'png'};base64,${btoa(s)}`; } return k; };

export class Session {
  // app gives: pdf, marks, reopen(bytes, map), formsChanged(), toast()
  constructor(app) { this.app = app; this.reset(); addEventListener('beforeunload', (e) => { if (this.unsaved) e.preventDefault(); }); }
  reset() { Object.assign(this, { bytes: null, engineHas: null, undone: [], done: [], now: null, password: '', edited: false, unsaved: false, label: '', busy: Promise.resolve(), disk: null, limits: false, replaced: false }); }

  // --- What's on screen, as one value that undo can go back to
  snapshot() { const { marks } = this.app; return { bytes: this.bytes, marks: marks.list.map((m) => ({ ...m })), pins: marks.pins.map((p) => ({ ...p })), forms: this.forms() }; }
  start() { this.now = this.snapshot(); this.app.historyChanged(); }
  forms() { return [...(this.app.pdf?.annotationStorage ?? [])].filter(([k, v]) => /^\d+R/.test(k) && v.value !== undefined).map(([k, v]) => ({ id: parseInt(k), key: k, value: v.value })); }
  // Called after every change. Quick changes of the same kind (typing, dragging a slider) count as one.
  record(label = 'Edit') {
    if (!this.now) return;
    const t = performance.now(), same = label === this.label && t - this.at < 1200; this.at = t; this.label = label;
    if (!same) { this.done.push({ ...this.now, what: label }); this.trim(); }
    this.undone = []; this.now = this.snapshot(); if (this.edited) this.unsaved = true; this.app.historyChanged();
  }
  trim() { // old copies of a big file are let go first
    const seen = new Set(); let total = 0;
    for (let i = this.done.length - 1; i >= 0; i--) { const b = this.done[i].bytes; if (b && !seen.has(b)) { seen.add(b); total += b.length; } if (total > 6e8 || this.done.length - i > 200) { this.done.splice(0, i + 1); return; } }
  }
  undo() { return this.step(this.done, this.undone); }
  redo() { return this.step(this.undone, this.done); }
  step(from, to) {
    return this.queue(async () => {
      const s = from.pop(); if (!s) return; try { to.push({ ...this.now, what: s.what }); this.label = '';
      const { marks, pdf } = this.app, reopened = s.bytes !== this.bytes;
      marks.list = s.marks.map((m) => ({ ...m })); marks.pins = s.pins.map((p) => ({ ...p }));
      if (reopened) { this.bytes = s.bytes; await this.app.reopen(s.bytes); }
      this.putForms(s.forms); this.now = { ...s }; this.unsaved = this.edited = this.edited || reopened;
      marks.close(); marks.refresh(); this.edited ? 0 : marks.save(); this.app.historyChanged(); this.app.toast(`${from === this.done ? 'Undone' : 'Redone'}: ${s.what}`, { ms: 1100 });
      } catch (e) { console.error(e); this.app.toast(`That didn’t work: ${e.message}`, { ms: 5000 }); }
    });
  }
  putForms(forms) {
    const store = this.app.pdf.annotationStorage, want = new Map(forms.map((f) => [f.key, f.value])), have = this.forms();
    if (have.length === forms.length && have.every((f) => JSON.stringify(want.get(f.key)) === JSON.stringify(f.value))) return;
    for (const f of have) if (!want.has(f.key)) store.remove(f.key);
    for (const [k, v] of want) store.setValue(k, { value: v });
    this.app.formsChanged();
  }

  // --- Changing the document
  queue(job) { const p = this.busy.then(job); this.busy = p.catch(() => {}); return p; }
  async ready() { // the engine holds the same document as the screen
    if (!this.bytes) { this.bytes = await this.app.pdf.getData(); for (const s of [this.now, ...this.done, ...this.undone]) if (s) s.bytes ??= this.bytes; } // so undo can go back to the original too
    if (this.engineHas !== this.bytes) { await call('load', { bytes: this.bytes, password: this.password }); this.engineHas = this.bytes; }
  }
  // Runs an operation of engine-core.js. Pages that moved take their markups and pins with them.
  run(op, args, label, { show = true } = {}) {
    return this.queue(async () => {
      await this.ready();
      let r; try { r = await call('run', { op, args, forms: this.forms() }); } catch (e) { this.engineHas = null; throw e; }
      this.done.push({ ...this.now, what: label }); this.trim(); this.undone = []; this.label = '';
      this.bytes = this.engineHas = r.bytes; this.edited = this.unsaved = true;
      const { marks } = this.app;
      if (r.map) {
        const follow = (list) => r.map.flatMap((old, i) => (old ? list.filter((m) => m.page === old).map((m) => ({ ...m, page: i + 1, id: m.id && r.map.indexOf(old) !== i ? newId() : m.id })) : []));
        marks.list = follow(marks.list); marks.pins = follow(marks.pins);
      }
      if (r.marks) marks.list.push(...r.marks.map(ours));
      if (show) await this.app.reopen(r.bytes, r.map);
      this.now = this.snapshot(); this.now.forms = []; marks.refresh(); this.app.historyChanged();
      return r;
    });
  }
  // Takes the comments out of a file, to go on editing them.
  adopt() { return this.queue(async () => { await this.ready(); const r = await call('run', { op: 'take', args: {}, forms: [] }); this.bytes = this.engineHas = r.bytes; return { marks: r.marks.map(ours) }; }); }
  // A question about the document as it is now: nothing changes.
  ask(name, args = {}) { return this.queue(async () => { await this.ready(); return call(name, args); }); }
  // The finished file. Markups go in as standard annotations, or as part of the page with `flat`.
  export(options = {}) {
    const marks = this.app.marks.list.filter((m) => m.kind !== 'redact').map((m) => ({ ...m, kind: m.kind === 'mark' ? 'highlight' : m.kind, hex: this.app.hexOf(m), png: m.png && pngBytes(m.png) }));
    return this.ask('export', { marks, forms: this.forms(), from: options.flat ? null : this.app.key, ...options });
  }
  get plain() { return !this.edited && !this.app.marks.list.length && !this.forms().length; } // nothing of yours in it
}
