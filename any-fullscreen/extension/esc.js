if (!globalThis.anyFullscreenEsc) {
  globalThis.anyFullscreenEsc = true;
  // Capture first, so a site that swallows Esc doesn't stop it. The site still gets the key too.
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.repeat && !document.fullscreenElement) chrome.runtime.sendMessage('esc'); }, true);
}
