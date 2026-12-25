// Drag on any video: sideways to scrub, up/down on the right half for volume, on the left half for brightness.
(() => {
  if (globalThis.videoGestures) return;
  globalThis.videoGestures = true;

  const START = 12; // px before a press becomes a gesture, so plain clicks still work
  const INTERACTIVE = 'button, a[href], input, select, textarea, [role=slider], [role=button], [role=menu], [role=menuitem], [contenteditable=""], [contenteditable=true]';
  let off = false, g = null, swallowUntil = 0;
  chrome.storage.local.get('off').then((s) => (off = !!s.off));
  chrome.storage.onChanged.addListener((c) => c.off && (off = !!c.off.newValue));

  // The video under the pointer, even when the site covers it with its own layer.
  function videoAt(root, x, y, depth = 0) {
    for (const el of root.elementsFromPoint(x, y)) {
      if (el instanceof HTMLVideoElement) return el;
      if (el.shadowRoot && depth < 3) { const v = videoAt(el.shadowRoot, x, y, depth + 1); if (v) return v; }
    }
    return null;
  }

  // The readout: a glass panel for scrubbing, and iOS-style level pills at the sides for volume and brightness.
  // It is a popover covering the video, so it sits in the top layer and shows over fullscreen videos too.
  const host = document.createElement('video-gestures-hud');
  host.popover = 'manual';
  host.style.cssText = 'all: initial; position: fixed; margin: 0; padding: 0; border: 0; background: transparent; pointer-events: none; overflow: visible;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    .wrap { position: absolute; inset: 0; color: #fff; font: 600 14px/1.2 system-ui, -apple-system, "Segoe UI", sans-serif; font-variant-numeric: tabular-nums; }
    .glass { position: absolute; opacity: 0; scale: .9; transition: opacity .16s ease, scale .28s cubic-bezier(.2, 1.4, .4, 1);
      background: rgba(16, 16, 22, .48); -webkit-backdrop-filter: blur(22px) saturate(180%); backdrop-filter: blur(22px) saturate(180%);
      border: 1px solid rgba(255, 255, 255, .14); box-shadow: 0 18px 50px rgba(0, 0, 0, .45), inset 0 1px 0 rgba(255, 255, 255, .1); }
    .wrap[data-mode=seek] .seek, .wrap[data-mode=vol] .vol, .wrap[data-mode=light] .light { opacity: 1; scale: 1; }
    .wrap.out .glass { opacity: 0; scale: .96; transition-duration: .25s; }
    svg { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }

    .seek { left: 50%; top: 50%; translate: -50% -50%; width: clamp(240px, 34%, 360px); padding: 18px 22px 20px; border-radius: 22px; text-align: center; }
    .seek .row { display: flex; align-items: center; justify-content: center; gap: 10px; }
    .seek .dir { width: 28px; height: 28px; fill: #fff; stroke: none; filter: drop-shadow(0 0 8px rgba(255, 120, 120, .7)); }
    .seek.back .dir { scale: -1 1; }
    .seek b { font-size: 34px; font-weight: 750; letter-spacing: -.5px; }
    .seek .sub { margin-top: 6px; display: flex; justify-content: center; align-items: center; gap: 8px; font-size: 13px; color: rgba(255, 255, 255, .72); }
    .seek .chip { font-size: 10.5px; font-weight: 700; letter-spacing: .6px; text-transform: uppercase; padding: 3px 7px; border-radius: 99px; background: rgba(255, 255, 255, .14); }
    .seek:not(.fine) .chip { display: none; }
    .track { position: relative; height: 6px; margin-top: 16px; border-radius: 99px; background: rgba(255, 255, 255, .16); }
    .track .fill { position: absolute; inset: 0 auto 0 0; width: var(--p); border-radius: inherit; background: linear-gradient(90deg, #ff4d6d, #ff9a5a); box-shadow: 0 0 14px rgba(255, 90, 100, .55); }
    .track .from { position: absolute; left: var(--s); top: -5px; width: 2px; height: 16px; margin-left: -1px; border-radius: 1px; background: rgba(255, 255, 255, .55); }
    .track .thumb { position: absolute; left: var(--p); top: 50%; width: 16px; height: 16px; translate: -50% -50%; border-radius: 50%; background: #fff; box-shadow: 0 0 0 5px rgba(255, 255, 255, .18), 0 0 18px rgba(255, 255, 255, .7); }

    .pill { top: 50%; translate: 0 -50%; width: 58px; height: clamp(150px, 48%, 280px); border-radius: 29px; }
    .vol { right: max(24px, 5%); } .light { left: max(24px, 5%); }
    .pill .pct { position: absolute; left: 50%; bottom: calc(100% + 10px); translate: -50% 0; font-size: 15px; text-shadow: 0 1px 8px rgba(0, 0, 0, .6); white-space: nowrap; }
    .pill .bar { position: absolute; inset: 6px; border-radius: 23px; overflow: hidden; background: rgba(255, 255, 255, .1); }
    .pill .fill { position: absolute; inset: auto 0 0 0; height: var(--p); transition: height .07s linear; }
    .vol .fill { background: linear-gradient(to top, #ffffff, #c9dcff); }
    .light .fill { background: linear-gradient(to top, #ffb648, #ffe7a3); box-shadow: 0 0 24px rgba(255, 190, 80, .6); }
    .pill .icon { position: absolute; left: 50%; bottom: 16px; translate: -50% 0; width: 26px; height: 26px; color: #fff; mix-blend-mode: difference; }
    .vol .w1, .vol .w2, .vol .x { opacity: 0; transition: opacity .12s; }
    .vol[data-level="1"] .w1, .vol[data-level="2"] .w1, .vol[data-level="2"] .w2, .vol[data-level="0"] .x { opacity: 1; }
    .light .rays { transform-origin: 12px 12px; rotate: var(--r); opacity: var(--o); }
  </style>
  <div class="wrap">
    <div class="glass seek"><div class="row"><svg class="dir" viewBox="0 0 24 24"><path d="M3 5.5v13l8.5-6.5zM12.5 5.5v13l8.5-6.5z"/></svg><b></b></div>
      <div class="sub"><span class="where"></span><span class="chip">Frame by frame</span></div>
      <div class="track"><i class="fill"></i><i class="from"></i><i class="thumb"></i></div></div>
    <div class="glass pill vol"><span class="pct"></span><div class="bar"><i class="fill"></i></div>
      <svg class="icon" viewBox="0 0 24 24"><path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path class="w1" d="M15.5 9.5a3.5 3.5 0 0 1 0 5"/><path class="w2" d="M18 7a7 7 0 0 1 0 10"/><path class="x" d="M16 9.5l5 5M21 9.5l-5 5"/></svg></div>
    <div class="glass pill light"><span class="pct"></span><div class="bar"><i class="fill"></i></div>
      <svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="currentColor"/><path class="rays" d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg></div>
  </div>`;
  const wrap = root.querySelector('.wrap'), $ = (sel) => root.querySelector(sel);
  let hideTimer;
  // Moves the readout over the video and shows one of: 'seek', 'vol', 'light'.
  function show(rect, mode, set) {
    clearTimeout(hideTimer);
    if (!host.isConnected) document.documentElement.append(host);
    if (!host.matches(':popover-open')) host.showPopover();
    Object.assign(host.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    wrap.dataset.mode = mode; wrap.classList.remove('out');
    set($(`.${mode}`));
  }
  const hideHud = () => {
    wrap.classList.add('out');
    hideTimer = setTimeout(() => { host.matches(':popover-open') && host.hidePopover(); delete wrap.dataset.mode; }, 260);
  };

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pct = (v) => `${Math.round(v * 100)}%`;
  function clock(t) {
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = (t % 60).toFixed(2).padStart(5, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  }
  function range(v) {
    const s = v.seekable;
    return s.length ? [s.start(0), s.end(s.length - 1)] : [0, Number.isFinite(v.duration) ? v.duration : 0];
  }
  const brightness = new WeakMap();

  addEventListener('pointerdown', (e) => {
    if (off || !e.isPrimary || e.button !== 0 || e.pointerType === 'touch') return;
    if (e.composedPath().some((el) => el instanceof Element && el.matches(INTERACTIVE))) return; // the site's own controls
    const v = videoAt(document, e.clientX, e.clientY);
    if (!v) return;
    const rect = v.getBoundingClientRect();
    if (v.controls && e.clientY > rect.bottom - 60) return; // the browser's own control bar
    g = { v, rect, x: e.clientX, y: e.clientY, lastX: e.clientX, lastT: e.timeStamp, id: e.pointerId, target: e.target, mode: null, rate: v.playbackRate };
  }, true);

  function begin(e) {
    const { v, rect } = g, dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (Math.abs(dx) > Math.abs(dy)) {
      const [lo, hi] = range(v);
      if (hi - lo <= 0) return (g = null); // nothing to seek in
      Object.assign(g, { mode: 'seek', from: v.currentTime, to: v.currentTime, wasPlaying: !v.paused, lo, hi });
      v.pause(); // shows each frame while you drag
    } else if (g.x > rect.left + rect.width / 2) Object.assign(g, { mode: 'volume', from: v.muted ? 0 : v.volume });
    else Object.assign(g, { mode: 'light', from: brightness.get(v) ?? 1 });
    g.lastX = e.clientX; g.lastT = e.timeStamp;
    // Tell the site the press is over, so press-and-hold features (YouTube's 2x speed) don't kick in during the drag...
    const at = { bubbles: true, cancelable: true, composed: true, clientX: g.x, clientY: g.y, button: 0, buttons: 0 };
    g.target.dispatchEvent(new PointerEvent('pointerup', { ...at, pointerId: g.id, isPrimary: true, pointerType: e.pointerType }));
    g.target.dispatchEvent(new MouseEvent('mouseup', at));
    // ...and keep the speed as it was, in case one already had.
    const rate = g.rate;
    g.keepRate = () => v.playbackRate !== rate && (v.playbackRate = rate);
    g.keepRate(); v.addEventListener('ratechange', g.keepRate);
    try { g.target.setPointerCapture(g.id); } catch {} // keep getting moves when the pointer leaves the video
    getSelection()?.removeAllRanges();
  }

  function move(e) {
    const { v, rect } = g, dy = e.clientY - g.y;
    if (g.mode === 'seek') {
      // Slow drags move frame by frame; fast drags cover more of the video, like mouse acceleration.
      const step = e.clientX - g.lastX, speed = Math.min(3, Math.abs(step) / Math.max(1, e.timeStamp - g.lastT)); // px per ms
      g.lastX = e.clientX; g.lastT = e.timeStamp;
      const perPx = 1 / 60 + ((g.hi - g.lo) / rect.width) * 0.1 * speed * speed;
      g.to = clamp(g.to + step * perPx, g.lo, g.hi);
      if (!v.seeking) v.currentTime = g.to;
      const d = g.to - g.from, span = g.hi - g.lo;
      show(rect, 'seek', (el) => {
        el.classList.toggle('back', d < 0); el.classList.toggle('fine', speed < 0.15);
        el.querySelector('b').textContent = `${d < 0 ? '−' : '+'}${clock(Math.abs(d))}`;
        el.querySelector('.where').textContent = `${clock(g.to)} / ${clock(g.hi)}`;
        el.style.setProperty('--p', `${((g.to - g.lo) / span) * 100}%`); el.style.setProperty('--s', `${((g.from - g.lo) / span) * 100}%`);
      });
    } else if (g.mode === 'volume') {
      const n = clamp(g.from - dy / Math.max(150, rect.height * 0.7), 0, 1);
      v.volume = n; v.muted = n === 0;
      show(rect, 'vol', (el) => {
        el.dataset.level = n === 0 ? 0 : n < 0.5 ? 1 : 2;
        el.querySelector('.pct').textContent = n === 0 ? 'Muted' : pct(n);
        el.style.setProperty('--p', pct(n));
      });
    } else {
      const n = clamp(g.from - (dy / Math.max(150, rect.height * 0.7)) * 1.4, 0.1, 1.5);
      brightness.set(v, n);
      if (Math.abs(n - 1) < 0.02) v.style.removeProperty('filter');
      else v.style.setProperty('filter', `brightness(${n})`, 'important');
      show(rect, 'light', (el) => {
        el.querySelector('.pct').textContent = pct(n);
        el.style.setProperty('--p', pct((n - 0.1) / 1.4));
        el.style.setProperty('--r', `${n * 90}deg`); el.style.setProperty('--o', 0.35 + n * 0.45);
      });
    }
  }

  addEventListener('pointermove', (e) => {
    if (!g || e.pointerId !== g.id) return;
    if (!g.mode) {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < START) return;
      begin(e);
      if (!g) return;
    }
    e.stopImmediatePropagation(); e.preventDefault();
    for (const c of e.getCoalescedEvents?.() ?? [e]) move(c);
  }, true);

  function end(e) {
    if (!e.isTrusted || !g || e.pointerId !== g.id) return; // not the release we sent ourselves
    const done = g; g = null;
    if (!done.mode) return; // just a click: leave it alone
    done.v.removeEventListener('ratechange', done.keepRate); done.keepRate();
    e.stopImmediatePropagation();
    swallowUntil = e.timeStamp + 400; // the click (and double click) the browser sends after a drag
    if (done.mode === 'seek') {
      done.v.currentTime = done.to;
      if (done.wasPlaying) done.v.play().catch(() => {});
    }
    hideHud();
  }
  addEventListener('pointerup', end, true);
  addEventListener('pointercancel', end, true);
  for (const type of ['mousemove', 'mouseup', 'click', 'dblclick', 'selectstart', 'dragstart']) {
    addEventListener(type, (e) => {
      if (!e.isTrusted) return;
      if ((g?.mode && type !== 'click' && type !== 'dblclick') || (e.timeStamp < swallowUntil && type !== 'mousemove')) { e.stopImmediatePropagation(); e.preventDefault(); }
    }, true);
  }
})();
