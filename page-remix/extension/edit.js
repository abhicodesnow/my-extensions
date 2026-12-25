// The editor: click a part, then hide, drag or resize it. Pressing the button again closes it.
(async () => {
  if (globalThis.pageRemixClose) return globalThis.pageRemixClose();
  globalThis.pageRemixClose = () => {}; // while it's opening
  const R = globalThis.pageRemix, S = globalThis.pageRemixSelect; await R.ready;
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const host = el('page-remix'), root = host.attachShadow({ mode: 'closed' }), look = new CSSStyleSheet();
  look.replaceSync(`
    #all { all: unset; position: fixed; inset: 0; overflow: hidden; cursor: pointer; user-select: none; touch-action: none; font: 14px/1.4 system-ui, sans-serif; color: #f2f5f8; }
    #over, #sel { position: absolute; display: none; box-sizing: border-box; pointer-events: none; } #over { border: 2px dashed #2dd4bf; background: #2dd4bf1f; } #sel { border: 2px solid #0d9488; box-shadow: 0 0 0 1px #fff8; pointer-events: auto; cursor: move; }
    #sel i { position: absolute; width: 14px; height: 14px; border-radius: 50%; background: #0d9488; border: 2px solid #fff; box-sizing: border-box; } .e { right: -8px; top: calc(50% - 7px); cursor: ew-resize; } .s { bottom: -8px; left: calc(50% - 7px); cursor: ns-resize; } .se { right: -8px; bottom: -8px; cursor: nwse-resize; }
    .panel { position: absolute; display: flex; align-items: center; gap: 4px; padding: 6px; border-radius: 12px; background: #16211f; box-shadow: 0 6px 28px #000a; cursor: default; box-sizing: border-box; width: max-content; max-width: calc(100vw - 16px); flex-wrap: wrap; }
    #bar { left: 50%; bottom: 16px; translate: -50%; } #note { padding: 0 10px; max-width: 560px; } #list { left: 50%; bottom: 76px; translate: -50%; flex-direction: column; align-items: stretch; flex-wrap: nowrap; max-height: 50vh; overflow: auto; min-width: 320px; } #list:empty { display: none; } #list div { display: flex; gap: 12px; justify-content: space-between; align-items: center; padding: 2px 4px 2px 10px; }
    button { all: unset; padding: 6px 11px; border-radius: 8px; cursor: pointer; white-space: nowrap; } button:hover { background: #ffffff1c; } button:focus-visible { outline: 2px solid #2dd4bf; } button:disabled { opacity: .4; cursor: default; } .main { background: #0d9488; font-weight: 600; } .main:hover { background: #0f766e; } [aria-pressed=true] { background: #ffffff2b; }`);
  root.adoptedStyleSheets = [look];
  const over = el('div', { id: 'over' }), sel = el('div', { id: 'sel' }, ...['e', 's', 'se'].map((className) => el('i', { className }))), tools = el('div', { className: 'panel' }), list = el('div', { id: 'list', className: 'panel' }), note = el('span', { id: 'note', role: 'status' }), bar = el('div', { id: 'bar', className: 'panel' });
  const all = el('div', { id: 'all', popover: 'manual' }, over, sel, tools, list, bar); tools.hidden = true; root.append(all); document.documentElement.append(host); all.showPopover();
  const stop = new AbortController(), on = (t, type, fn) => t.addEventListener(type, fn, { capture: true, signal: stop.signal, passive: false });
  const button = (textContent, onclick, more = {}) => el('button', { textContent, onclick, ...more });
  const START = 'Click a part of the page to change it.', say = (t) => { note.textContent = t; };

  // --- What's under the mouse
  const LOCKED = 'lock-in-timer, lock-in-cover'; // Lock-In Mode's timer is meant to stay
  const usable = (e) => e && e !== document.body && document.body.contains(e) && !e.closest(LOCKED);
  const at = (x, y) => { let e = document.elementsFromPoint(x, y).find((e) => e !== host && !e.closest(LOCKED)); e = e?.closest('svg') ?? e; return usable(e) ? e : null; };
  // Clicking a word means the text around it; ▼ still gets to the word.
  const block = (e) => { let p = e; while (p && getComputedStyle(p).display === 'inline' && !/^(img|video|canvas|svg|iframe|button|input)$/.test(p.localName) && usable(p.parentElement)) p = p.parentElement; return p; };
  const same = (a, b) => { const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(); return ['x', 'y', 'width', 'height'].every((k) => Math.abs(p[k] - q[k]) < 2); };
  const bigger = (e) => { let p = e.parentElement; while (usable(p) && (same(p, e) || !p.getBoundingClientRect().width)) p = p.parentElement; return usable(p) ? p : null; };

  // --- Changes, with undo
  const undo = []; let cur = null, under = null, raw = null, drag = null, original = false;
  const copy = () => JSON.parse(JSON.stringify(R.changes)), remember = () => { undo.push(copy()); if (undo.length > 100) undo.shift(); };
  const target = () => ({ sel: cur.alike ? cur.kin.sel : cur.name.sel, path: cur.site ? undefined : R.pathOf() });
  const mine = (changes = R.changes) => { const t = target(); return changes.find((c) => c.sel === t.sel && c.path === t.path); };
  const empty = (c) => !c.hide && !c.x && !c.y && !c.w && !c.h;
  function set(props) {
    const all = copy(); let c = mine(all); if (!c) all.push(c = { ...target(), label: cur.label, fix: cur.fix }); Object.assign(c, props); R.preview(all.filter((x) => !empty(x)));
  }
  async function keep() { try { await R.save(); } catch (e) { say(`Couldn’t save: ${e.message}`); } drawBar(); }
  function back() { if (!undo.length) return; R.preview(undo.pop()); if (cur && !cur.e.getClientRects().length) choose(null); keep(); drawTools(); say('Undone.'); }

  function choose(e) {
    if (!e) { cur = null; tools.hidden = true; sel.style.display = 'none'; return; }
    const cs = getComputedStyle(e), up = e.parentElement ? getComputedStyle(e.parentElement) : cs, name = S.one(e), kin = S.alike(e), had = R.changes.find((c) => R.here(c) && e.matches(c.sel)), picture = /^(img|video|canvas|svg)$/.test(e.localName);
    const text = (e.getAttribute('aria-label') || e.querySelector('h1,h2,h3,h4')?.textContent || e.innerText || e.getAttribute('alt') || '').replace(/\s+/g, ' ').trim().slice(0, 40);
    cur = { e, name, kin, alike: !!had && had.sel === kin?.sel, site: had ? !had.path : !name.fragile, label: text || e.id || e.localName, picture,
      fix: had?.fix ?? { static: cs.position === 'static', inline: cs.display === 'inline' && !picture, flex: /flex/.test(up.display), picture } };
    if (had && !cur.alike) cur.name = { sel: had.sel, fragile: name.fragile };
    over.style.display = 'none'; tools.hidden = false; drawTools(); say(name.fragile && !cur.alike ? 'This part has no name of its own, so it’s remembered by its place. If the site changes, you may have to redo it.' : 'Drag it to move it. Drag a dot to resize it.');
  }
  function again(props) { // switching "all like this" or "whole site" takes the change along
    const old = mine(); Object.assign(cur, props); if (props.site && cur.name.fragile && !cur.alike) say('Careful: this part is only known by its place, so on other pages this may change something else.');
    if (!old) return drawTools(); remember(); const t = target(); R.preview([...copy().filter((c) => !(c.sel === old.sel && c.path === old.path) && !(c.sel === t.sel && c.path === t.path)), { ...old, sel: t.sel, path: t.path }]); keep(); drawTools();
  }
  function hide() { remember(); set({ hide: true }); keep(); const n = cur.alike ? cur.kin.count : 1; choose(null); say(`${n > 1 ? `Hidden, all ${n}` : 'Hidden'}. Ctrl+Z brings it back.`); }

  function drawTools() {
    if (!cur) return; const up = bigger(cur.e);
    tools.replaceChildren(button('Hide', hide, { className: 'main' }), button('▲ Bigger part', () => choose(up), { disabled: !up, title: 'Choose the box around it (↑)' }), button('▼ Smaller part', smaller, { title: 'Choose the part inside (↓)' }),
      ...(cur.kin ? [button(`All ${cur.kin.count} like this`, () => again({ alike: !cur.alike }), { ariaPressed: cur.alike, title: 'Change every part of this kind' })] : []),
      button('Whole site', () => again({ site: !cur.site }), { ariaPressed: cur.site, title: 'On: every page of this site. Off: only pages like this one' }), ...(mine() ? [button('Put back', () => { remember(); const m = mine(); R.preview(R.changes.filter((c) => c !== m)); keep(); drawTools(); say('Back to how the site made it.'); })] : []));
  }
  function smaller() { if (!cur) return; let e = raw && cur.e.contains(raw) ? raw : cur.e.querySelector('*'); while (e && e !== cur.e && bigger(e) && bigger(e) !== cur.e && cur.e.contains(bigger(e))) e = bigger(e); if (e && e !== cur.e && usable(e)) choose(e); }
  function drawBar() {
    const now = R.changes.filter(R.here), n = now.length;
    bar.replaceChildren(note, button('Undo', back, { disabled: !undo.length }), button(`Changes: ${n}`, () => { list.open = !list.open; drawBar(); }, { disabled: !n, ariaPressed: !!list.open && !!n }), button('See original', () => { original = !original; R.sheet.disabled = original; drawBar(); }, { ariaPressed: original, disabled: !n }), button('Done', close, { className: 'main' }));
    if (!n) list.open = false;
    list.replaceChildren(...(list.open ? [...now.map((c) => el('div', {}, el('span', { textContent: `${c.hide ? 'Hidden' : [(c.x || c.y) && 'Moved', (c.w || c.h) && 'Resized'].filter(Boolean).join(' and ')}: ${c.label}` }), button('Put back', () => { remember(); R.preview(R.changes.filter((x) => x !== c)); keep(); drawTools(); }))), button('Put everything on this page back', () => { remember(); R.preview(R.changes.filter((c) => !R.here(c))); keep(); drawTools(); say('Everything is back. Undo returns your changes.'); })] : []));
  }

  // --- Mouse
  const ours = (e) => { const t = e.composedPath()[0]; return tools.contains(t) || bar.contains(t) || list.contains(t); };
  on(all, 'pointerdown', (e) => {
    if (e.button || ours(e)) return; e.preventDefault(); const t = e.composedPath()[0], r = cur?.e.getBoundingClientRect(), c = cur && mine();
    drag = { from: [e.clientX, e.clientY], how: t.localName === 'i' ? t.className : cur && sel.contains(t) ? 'move' : 'pick', w: r?.width, h: r?.height, x: c?.x ?? 0, y: c?.y ?? 0, moved: false }; all.setPointerCapture(e.pointerId);
  });
  on(all, 'pointermove', (e) => {
    if (!drag) { if (ours(e) || sel.contains(e.composedPath()[0])) { under = null; return; } under = block(at(e.clientX, e.clientY)); return; }
    const dx = e.clientX - drag.from[0], dy = e.clientY - drag.from[1]; if (drag.how === 'pick' || (!drag.moved && Math.hypot(dx, dy) < 5)) return;
    if (!drag.moved) { drag.moved = true; if (original) { original = R.sheet.disabled = false; drawBar(); } remember(); }
    const px = (v) => Math.max(20, Math.round(v));
    if (drag.how === 'move') set({ x: Math.round(drag.x + dx), y: Math.round(drag.y + dy) });
    else set({ ...(drag.how !== 's' && { w: px(drag.w + dx) }), ...(drag.how !== 'e' && !(cur.picture && drag.how === 'se') && { h: px(drag.h + dy) }) });
  });
  on(all, 'pointerup', (e) => {
    if (!drag) return; const d = drag; drag = null;
    if (!d.moved) { raw = at(e.clientX, e.clientY); return choose(block(raw)); }
    keep(); drawTools(); say(cutOff() ? 'Part of it is cut off by the box around it. Press ▲ to move that box instead.' : 'Saved.');
  });
  on(all, 'pointercancel', () => { if (drag?.moved) keep(); drag = null; });
  function cutOff() { const r = cur.e.getBoundingClientRect(); for (let p = cur.e.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p), b = p.getBoundingClientRect(); if ((s.overflowX !== 'visible' || /paint|content|strict/.test(s.contain)) && (r.left < b.left - 2 || r.right > b.right + 2 || (/hidden|clip/.test(s.overflowY) && (r.top < b.top - 2 || r.bottom > b.bottom + 2)))) return true; } return false; }
  on(all, 'wheel', (e) => { // the page is under our sheet, so scrolling is passed on
    if (ours(e)) return; e.preventDefault(); const m = e.deltaMode === 1 ? 32 : 1;
    for (let p = at(e.clientX, e.clientY); p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll/.test(s.overflowY) && p.scrollHeight > p.clientHeight + 1) { const was = p.scrollTop; p.scrollTop += e.deltaY * m; if (p.scrollTop !== was) return; } }
    scrollBy(e.deltaX * m, e.deltaY * m);
  });
  on(window, 'keydown', (e) => {
    const k = e.key, step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[k];
    if (k === 'Escape') cur ? (choose(null), say(START)) : close();
    else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') back();
    else if (cur && e.shiftKey && step) { remember(); const c = mine(); set({ x: (c?.x ?? 0) + step[0], y: (c?.y ?? 0) + step[1] }); keep(); drawTools(); }
    else if (cur && (k === 'Delete' || k === 'Backspace')) hide();
    else if (cur && k === 'ArrowUp') { const p = bigger(cur.e); if (p) choose(p); }
    else if (cur && k === 'ArrowDown') smaller();
    else if (!['Enter', ' ', 'Tab'].includes(k)) return;
    else { if (e.composedPath()[0] !== host && document.activeElement !== host && k !== 'Tab') e.preventDefault(); return; }
    e.preventDefault(); e.stopImmediatePropagation();
  });
  const place = (box, r) => { box.style.cssText = `display:block;left:${r.x}px;top:${r.y}px;width:${r.width}px;height:${r.height}px`; };
  (function follow() { // keeps the frames on their parts while the page scrolls or changes
    if (stop.signal.aborted) return;
    if (under?.isConnected && under !== cur?.e && !drag) place(over, under.getBoundingClientRect()); else over.style.display = 'none';
    if (cur && !cur.e.isConnected) choose(document.querySelector(target().sel)); // the site drew it again
    if (cur) {
      const r = cur.e.getBoundingClientRect(); place(sel, r); const w = tools.offsetWidth, h = tools.offsetHeight, below = r.bottom + 14, top = r.top - h - 14 > 4 ? r.top - h - 14 : below + h < innerHeight - 70 ? below : 8;
      tools.style.left = `${Math.max(8, Math.min(innerWidth - w - 8, r.x))}px`; tools.style.top = `${Math.max(8, Math.min(innerHeight - h - 80, top))}px`;
    }
    requestAnimationFrame(follow);
  })();
  function close() { stop.abort(); R.sheet.disabled = false; host.remove(); globalThis.pageRemixClose = null; }
  globalThis.pageRemixClose = close; say(START); drawBar();
})();
