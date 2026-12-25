(() => {
  if (globalThis.popOutCancel) return globalThis.popOutCancel(); // pressing the key again cancels

  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    #all { all: unset; position: fixed; inset: 0; overflow: hidden; cursor: crosshair; user-select: none; touch-action: none; }
    #all.done { pointer-events: none; }
    #box { position: absolute; display: none; box-sizing: border-box; border: 2px solid #7c6bf0; background: #7c6bf026; outline: 200vmax solid #0005; }
    #note { position: absolute; left: 50%; top: 24px; translate: -50%; width: max-content; max-width: min(560px, 90vw); box-sizing: border-box; padding: 10px 16px; border-radius: 10px;
      font: 14px/1.45 system-ui, sans-serif; color: #f2f5f8; background: #1c1a26; box-shadow: 0 4px 18px #0008; pointer-events: none; }`);
  root.adoptedStyleSheets = [sheet];
  const all = Object.assign(document.createElement('div'), { id: 'all', popover: 'manual' });
  const box = Object.assign(document.createElement('div'), { id: 'box' });
  const note = Object.assign(document.createElement('div'), { id: 'note', role: 'status' });
  all.append(box, note);
  root.append(all);
  document.documentElement.append(host);
  all.showPopover();

  const stop = new AbortController();
  const close = globalThis.popOutCancel = () => { stop.abort(); host.remove(); globalThis.popOutCancel = null; };
  const tell = (message) => {
    stop.abort();
    if (!host.isConnected) { document.documentElement.append(host); all.showPopover(); }
    box.style.display = 'none';
    all.className = 'done';
    note.textContent = message;
    globalThis.popOutCancel = null;
    setTimeout(() => host.remove(), 5000);
  };
  if (!globalThis.documentPictureInPicture) return tell(isSecureContext ? 'This browser has no floating windows. Update it and try again.' : "This site doesn't use https, and the browser only allows floating windows on sites that do.");
  note.textContent = 'Click something to pop it out, or drag a box. ↑ ↓ for bigger or smaller, Esc to cancel.';

  const elementAt = (x, y) => {
    let found = document.elementsFromPoint(x, y).find(e => e !== host);
    for (let inner; found?.shadowRoot && (inner = found.shadowRoot.elementFromPoint(x, y)) && inner !== found;) found = inner;
    return found;
  };
  const parentOf = (e) => e.parentElement ?? e.getRootNode().host;
  // The part of a box that's on screen.
  const onScreen = (r) => {
    const x = Math.max(0, r.x), y = Math.max(0, r.y);
    return { x, y, w: Math.min(innerWidth, r.x + r.width) - x, h: Math.min(innerHeight, r.y + r.height) - y };
  };
  const outline = (a) => { box.style.cssText = `display:block;left:${a.x}px;top:${a.y}px;width:${a.w}px;height:${a.h}px`; };

  let under, chosen, from, dragged;
  const choose = (e) => { chosen = e; outline(onScreen(e.getBoundingClientRect())); };
  const on = (target, type, fn) => target.addEventListener(type, fn, { capture: true, signal: stop.signal });
  on(window, 'keydown', (e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowUp' && chosen && parentOf(chosen)) choose(parentOf(chosen));
    else if (e.key === 'ArrowDown' && chosen) { let e2 = under; while (e2 && e2 !== chosen && parentOf(e2) !== chosen) e2 = parentOf(e2); if (e2) choose(e2); }
    else if (e.key === 'Enter' && chosen) pick(onScreen(chosen.getBoundingClientRect()), chosen);
    else return;
    e.preventDefault();
    e.stopImmediatePropagation();
  });
  on(all, 'pointerdown', (e) => { if (e.button) return; from = [e.clientX, e.clientY]; all.setPointerCapture(e.pointerId); });
  on(all, 'pointermove', (e) => {
    const x = Math.min(Math.max(e.clientX, 0), innerWidth), y = Math.min(Math.max(e.clientY, 0), innerHeight);
    if (from && (dragged || Math.hypot(x - from[0], y - from[1]) > 6)) {
      dragged = { x: Math.min(x, from[0]), y: Math.min(y, from[1]), w: Math.abs(x - from[0]), h: Math.abs(y - from[1]) };
      return outline(dragged);
    }
    const now = elementAt(x, y);
    if (now && now !== under) { under = now; choose(now); }
  });
  on(all, 'pointerup', (e) => {
    if (e.button || !from) return;
    from = null;
    if (!dragged) { under = elementAt(e.clientX, e.clientY); chosen ??= under; if (chosen) pick(onScreen(chosen.getBoundingClientRect()), chosen); return; }
    const a = dragged;
    dragged = null;
    if (a.w < 10 || a.h < 10) return;
    // Follow the smallest thing that holds the whole box, so it keeps up when the page scrolls.
    let holder = elementAt(a.x + a.w / 2, a.y + a.h / 2);
    for (let r; holder && parentOf(holder); holder = parentOf(holder)) {
      r = holder.getBoundingClientRect();
      if (r.left <= a.x && r.top <= a.y && r.right >= a.x + a.w && r.bottom >= a.y + a.h) break;
    }
    pick(a, holder ?? document.documentElement, true);
  });

  async function pick(area, anchor, drawn) {
    if (area.w < 4 || area.h < 4) return;
    close();
    let pip;
    try {
      pip = await documentPictureInPicture.requestWindow({ width: Math.round(Math.max(area.w, 240)), height: Math.round(Math.max(area.h, 60)) });
    } catch (e) { return tell(`The browser didn't open a floating window: ${e.message}`); }
    await chrome.runtime.sendMessage('picked');
    const frame = pip.document.createElement('iframe'); // the extension's own page, so the site can't see the picture
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0';
    frame.allow = 'display-capture';
    frame.src = chrome.runtime.getURL('view.html');
    pip.document.body.append(frame);
    const view = new URL(frame.src).origin;

    const start = anchor.getBoundingClientRect();
    const inside = { x: area.x - start.x, y: area.y - start.y };
    const whole = !drawn && Math.abs(area.w - start.width) < 1 && Math.abs(area.h - start.height) < 1; // then follow its size too
    let last = { x: area.x + scrollX, y: area.y + scrollY, w: area.w, h: area.h }; // place in the page, for when the site replaces the element
    const where = () => {
      const r = anchor.getBoundingClientRect();
      if (anchor.isConnected && r.width && r.height) last = { x: r.x + inside.x + scrollX, y: r.y + inside.y + scrollY, w: whole ? r.width : area.w, h: whole ? r.height : area.h };
      const x = last.x - scrollX, y = last.y - scrollY;
      return { x, y, w: last.w, h: last.h, across: innerWidth, down: innerHeight, seen: x > -2 && y > -2 && x + last.w < innerWidth + 2 && y + last.h < innerHeight + 2 };
    };
    let sent = '';
    const follow = () => {
      const now = JSON.stringify(where());
      if (now !== sent && ready) { sent = now; frame.contentWindow.postMessage(JSON.parse(now), '*'); }
      pip.requestAnimationFrame(follow); // the floating window's clock: it runs when this tab is in the background
    };
    let ready = false;
    pip.addEventListener('message', ({ source, origin, data }) => {
      if (source !== frame.contentWindow || !/^chrome-extension:/.test(origin)) return;
      if (data === 'ready') { ready = true; return; }
      const target = elementAt(data.x, data.y);
      if (!target) return;
      if (data.scroll) {
        for (let e = target; e && e !== document.body && e !== document.documentElement; e = parentOf(e)) {
          if (e.scrollHeight > e.clientHeight && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e.scrollBy(0, data.scroll);
        }
      } else if (!target.closest('a[href]:not([href^="#"])')) { // a link would leave the page and close the window
        const how = { bubbles: true, composed: true, cancelable: true, clientX: data.x, clientY: data.y, pointerId: 1, isPrimary: true };
        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) target.dispatchEvent(new (type.startsWith('p') ? PointerEvent : MouseEvent)(type, how));
      }
    });
    follow();
  }
})();
