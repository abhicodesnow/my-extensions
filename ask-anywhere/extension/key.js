// Watches for Ctrl+/ and holds the chat box. The chat itself is ask.html in a frame, so the website can't read it.
globalThis.askAnywhere ??= (() => {
  const CODE = '.monaco-editor, .cm-editor, .CodeMirror, .ace_editor'; // there Ctrl+/ comments a line; Alt+A still opens the chat
  addEventListener('keydown', (e) => {
    if (!e.isTrusted || !chrome.runtime?.id || !(e.ctrlKey || e.metaKey) || e.altKey || !(e.key === '/' || e.code === 'Slash') || e.composedPath()[0].closest?.(CODE)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) chrome.runtime.sendMessage({ ask: 'toggle' });
  }, true);
  if (top !== window) return true;

  let host, box, frame, before;
  const open = () => {
    before = document.activeElement;
    if (!host?.isConnected) {
      host = document.createElement('ask-anywhere'); const root = host.attachShadow({ mode: 'closed' }), look = new CSSStyleSheet();
      look.replaceSync(`div { position: fixed; inset: 12vh auto auto 50%; translate: -50% 0; width: min(680px, calc(100vw - 24px)); padding: 0; border: 0; background: none; overflow: visible; }
        iframe { display: block; width: 100%; height: 110px; max-height: 74vh; border: 0; border-radius: 16px; background: #16201f; box-shadow: 0 12px 48px #0009, 0 0 0 1px #ffffff24; }`);
      root.adoptedStyleSheets = [look];
      box = document.createElement('div'); box.popover = 'manual';
      frame = document.createElement('iframe'); frame.src = chrome.runtime.getURL('ask.html'); frame.title = 'Ask Anywhere'; frame.allow = 'clipboard-write'; frame.onload = () => frame.focus();
      box.append(frame); root.append(box); document.documentElement.append(host);
    }
    box.showPopover(); frame.focus();
  };
  const isOpen = () => host?.isConnected && box.matches(':popover-open');
  const hide = () => { frame.blur(); window.focus(); box.hidePopover(); }; // without this the hidden box keeps the keyboard, and neither Ctrl+/ nor the site's own keys work
  const close = () => { hide(); before?.focus?.({ preventScroll: true }); }; // the chat stays until you leave the page
  chrome.runtime.onMessage.addListener((m) => {
    if (m.ask === 'toggle') isOpen() ? close() : open();
    if (m.ask === 'close' && isOpen()) close();
    if (m.height && frame) frame.style.height = `${m.height}px`;
  });
  addEventListener('pointerdown', (e) => { if (e.isTrusted && isOpen() && e.target !== host) hide(); }, true);
  return true;
})();
