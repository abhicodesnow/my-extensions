// The frozen picture and the box you drag. Closed shadow root: the page can't look inside.
globalThis.snipText = async (shot) => {
  globalThis.snipTextClose?.();
  const bytes = Uint8Array.from(atob(shot.slice(shot.indexOf(',') + 1)), c => c.charCodeAt(0));
  const picture = await createImageBitmap(new Blob([bytes], { type: 'image/png' })); // works under any page policy

  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'closed' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    dialog { all: unset; position: fixed; inset: 0; overflow: hidden; cursor: crosshair; user-select: none; touch-action: none; }
    dialog::backdrop { background: none; }
    .done { pointer-events: none; }
    canvas { position: absolute; left: 0; top: 0; width: 100vw; height: 100vh; }
    #box { position: absolute; left: 0; top: 0; outline: 200vmax solid #0006; }
    #box.on { border: 2px solid #4db6ff; box-sizing: border-box; }
    #note { position: absolute; left: 50%; top: 24px; translate: -50%; max-width: min(520px, 90vw); box-sizing: border-box; padding: 10px 16px; border-radius: 10px;
      font: 14px/1.45 system-ui, sans-serif; color: #f2f5f8; background: #1c2127; box-shadow: 0 4px 18px #0008; white-space: pre-wrap; overflow-wrap: anywhere; cursor: default; }
    .done canvas, .done #box { display: none; }`);
  root.adoptedStyleSheets = [sheet];
  const all = document.createElement('dialog'); // a modal one, because only that gets clicks over a fullscreen video
  const canvas = Object.assign(document.createElement('canvas'), { width: picture.width, height: picture.height });
  const box = Object.assign(document.createElement('div'), { id: 'box' });
  const note = Object.assign(document.createElement('div'), { id: 'note', role: 'status', textContent: 'Drag a box around the text. Esc to cancel.' });
  all.append(canvas, box, note);
  root.append(all);
  canvas.getContext('2d').drawImage(picture, 0, 0);

  const stop = new AbortController();
  const close = globalThis.snipTextClose = () => { stop.abort(); host.remove(); picture.close(); globalThis.snipTextClose = null; };
  const on = (target, type, fn) => target.addEventListener(type, fn, { capture: true, signal: stop.signal });
  const finish = (message, stay = 2500) => {
    note.textContent = message;
    all.className = 'done';
    all.close(); // the page is usable again while the message shows
    all.popover = 'manual';
    all.showPopover();
    setTimeout(() => { if (host.isConnected) close(); }, stay);
  };

  let from = null, area = null, busy = false;
  on(window, 'keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } });
  on(all, 'cancel', close);
  on(window, 'resize', () => { if (!busy) close(); }); // the picture no longer lines up
  on(all, 'pointerdown', (e) => { if (e.button || busy) return; from = [e.clientX, e.clientY]; all.setPointerCapture(e.pointerId); });
  on(all, 'pointermove', (e) => {
    if (!from || busy) return;
    const x = Math.min(Math.max(e.clientX, 0), innerWidth), y = Math.min(Math.max(e.clientY, 0), innerHeight);
    area = { x: Math.min(x, from[0]), y: Math.min(y, from[1]), w: Math.abs(x - from[0]), h: Math.abs(y - from[1]) };
    box.className = 'on';
    box.style.cssText = `left:${area.x}px;top:${area.y}px;width:${area.w}px;height:${area.h}px`;
  });
  on(all, 'pointerup', async () => {
    from = null;
    if (busy || !area || area.w < 5 || area.h < 5) return; // a plain click does nothing
    busy = true;
    note.textContent = 'Reading…';
    const k = picture.width / innerWidth; // screen pixels per page pixel
    const crop = Object.fromEntries(Object.entries(area).map(([name, v]) => [name, Math.round(v * k)]));
    const answer = await chrome.runtime.sendMessage({ shot, crop }).catch(() => ({ error: 'That took too long. Press the shortcut again.' }));
    const { smart } = answer ?? {};
    const title = smart === 'saved' ? 'Copied and saved in Smart Clipboard' : smart && smart !== 'off' ? `Copied, but not saved in Smart Clipboard because ${smart}` : 'Copied';
    if (answer?.text) finish(`${title}:\n${answer.text.length > 200 ? answer.text.slice(0, 200) + '…' : answer.text}`);
    else finish(answer?.error ?? 'No text found there. Try a slightly bigger box.', 4000);
  });

  // The page underneath shouldn't react to the drag.
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick', 'contextmenu', 'wheel']) {
    all.addEventListener(type, (e) => { e.stopPropagation(); if (type !== 'pointerdown') e.preventDefault(); });
  }

  document.documentElement.append(host);
  all.showModal();
};
