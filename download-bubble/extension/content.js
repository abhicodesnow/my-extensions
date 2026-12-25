// Shows the download card in the corner, closes it after 5 seconds (not while you're pointing at it),
// and makes Ctrl+C copy the download while it's showing, unless you have text selected.
(() => {
  if (window.top !== window || globalThis.downloadBubble) return;
  globalThis.downloadBubble = true;

  let host = null, frame = null, file = null, timer = 0, held = false, dragUntil = 0;

  function close() {
    clearTimeout(timer);
    if (!host) return;
    const old = host; host = frame = file = null;
    old.shadowRoot?.querySelector('iframe')?.classList.add('out');
    setTimeout(() => old.remove(), 250);
  }
  const later = (ms = 5000) => { clearTimeout(timer); timer = setTimeout(() => !held && close(), ms); };

  function show(url) {
    if (host) { host.remove(); host = null; }
    host = document.createElement('download-bubble');
    host.style.cssText = 'all: initial; position: fixed; right: 18px; bottom: 18px; z-index: 2147483647;';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>
      iframe { display: block; width: 320px; height: 88px; border: 0; border-radius: 16px; color-scheme: normal; background: transparent;
        box-shadow: 0 14px 40px rgba(0, 0, 0, .35); animation: in .35s cubic-bezier(.2, 1.3, .4, 1); transition: opacity .25s, translate .25s; }
      iframe.out { opacity: 0; translate: 0 12px; }
      @keyframes in { from { opacity: 0; translate: 0 24px; scale: .92; } }
    </style>`;
    frame = document.createElement('iframe');
    frame.src = url;
    frame.allow = 'clipboard-write';
    frame.title = 'Finished download';
    root.append(frame);
    document.documentElement.append(host);
    held = false; file = null;
    later();
  }

  // Messages come from the background and from the card itself (never from the page).
  chrome.runtime.onMessage.addListener((m) => {
    if (m.bubble) show(m.bubble);
    if (!host) return;
    if (m.ready) file = m.ready;                                     // what Ctrl+C should copy
    // Pointing at the card keeps it open. The card can tell when the pointer arrives; the page sees it come back.
    if (m.hold === true) { held = true; clearTimeout(timer); }
    if (typeof m.hold === 'number') { dragUntil = Date.now() + m.hold; later(m.hold); } // a drag is under way: give it time
    if (m.close) close();
  });

  addEventListener('mousemove', () => { if (held) { held = false; later(Math.max(4000, dragUntil - Date.now())); } }, { passive: true, capture: true });

  const editingSelection = (el) => /^(INPUT|TEXTAREA)$/.test(el?.tagName) && el.selectionStart !== el.selectionEnd;
  addEventListener('keydown', (e) => {
    if (!host || !file || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.key.toLowerCase() !== 'c') return;
    if (String(getSelection()) || editingSelection(document.activeElement)) return; // you're copying your own selection
    e.preventDefault(); e.stopImmediatePropagation();
    copy().then(() => chrome.runtime.sendMessage({ copied: file.token }), () => chrome.runtime.sendMessage({ copied: file.token, failed: true }));
    later(1800);
  }, true);

  // An image goes on the clipboard as an image (it pastes into chats and emails); any other file as its full path.
  async function copy() {
    const { token, image, path } = file;
    if (image && navigator.clipboard?.write) {
      const png = chrome.runtime.sendMessage({ wantPng: token }).then((dataUrl) => {
        const bytes = Uint8Array.from(atob(dataUrl.split(',')[1]), (c) => c.charCodeAt(0));
        return new Blob([bytes], { type: 'image/png' });
      });
      return navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    }
    if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(path);
    // A plain http page has no clipboard API: fall back to the old copy command.
    const put = (e) => { e.clipboardData.setData('text/plain', path); e.preventDefault(); };
    addEventListener('copy', put, { once: true, capture: true });
    if (!document.execCommand('copy')) throw new Error('copy failed');
  }
})();
