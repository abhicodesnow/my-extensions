// While the timer runs: marks the page so youtube.css can hide recommendations, and covers the pages that are nothing but a feed.
(() => {
  if (globalThis.lockInYouTube) return;
  globalThis.lockInYouTube = true;
  const FEED = /^\/($|shorts(\/|$)|gaming|feed\/(trending|explore|subscriptions))/;
  const page = document.documentElement;
  let until = 0;

  const cover = document.createElement('lock-in-cover');
  document.querySelectorAll('lock-in-cover').forEach((e) => e.remove()); // left by the version before a reload
  const root = cover.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
    :host { all: initial; position: fixed; inset: 56px 0 0; z-index: 2000; display: grid; place-content: center; justify-items: center; gap: 10px; text-align: center;
      color: light-dark(#1f2933, #e8edf2); background: light-dark(#fff, #0f0f0f); font: 16px/1.5 system-ui, sans-serif; }
    h1 { margin: 0; font-size: 18px; font-weight: 600; color: light-dark(#2e7d5b, #7fd1ab); }
    time { font-size: 72px; line-height: 1.1; font-weight: 300; font-variant-numeric: tabular-nums; }
    p { margin: 0; color: light-dark(#5b6672, #a3adb8); }
  </style><h1>Locked in</h1><time></time><p>Search above for what you came to watch.</p>`;

  function update() {
    if (!chrome.runtime?.id) { clearInterval(ticking); cover.remove(); page.removeAttribute('lock-in'); page.removeAttribute('lock-in-feed'); return; } // the extension was reloaded or removed
    const left = until - Date.now(), on = left > 0, feed = on && FEED.test(location.pathname);
    page.toggleAttribute('lock-in', on);
    page.toggleAttribute('lock-in-feed', feed);
    if (!feed) cover.remove();
    else {
      if (!cover.isConnected) page.append(cover);
      cover.style.colorScheme = page.hasAttribute('dark') ? 'dark' : 'light'; // YouTube's own theme, not the system's
      root.querySelector('time').textContent = clock(left);
      if (location.pathname.startsWith('/shorts')) document.querySelectorAll('video').forEach((v) => v.pause()); // or it would keep playing under the cover
    }
    // "Up next" would play a recommendation by itself when a video ends. Playlists don't use this button, so they carry on.
    if (on) for (const b of document.querySelectorAll('.ytp-autonav-endscreen-upnext-cancel-button')) if (b.closest('.ytp-autonav-endscreen-countdown-overlay')?.style.display !== 'none') b.click();
  }
  chrome.storage.local.get('until').then((s) => { until = s.until ?? 0; update(); });
  chrome.storage.onChanged.addListener((c) => { if (c.until) { until = c.until.newValue ?? 0; update(); } });
  navigation.addEventListener('currententrychange', update); // YouTube changes pages without reloading
  const ticking = setInterval(update, 500);
})();
