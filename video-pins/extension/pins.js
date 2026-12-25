// Press P while watching a video to pin the moment. Pins glow on the site's own progress bar: click one to jump back,
// right-click to remove it. They're saved per video, so they're still there next time.
(() => {
  if (globalThis.videoPins) return;
  globalThis.videoPins = true;

  const SKIP = /^(t|start|time_continue|si|feature|pp|index|list|ab_channel|utm_\w+)$/i; // address parts that don't change the video
  let video = null, key = null, pins = [], spots = [], onPin = false, bar = null, barCheckedAt = 0, hoverUntil = 0, toastUntil = 0, justAdded = -1;

  // A popover sits in the top layer, so the pins also show over fullscreen videos.
  const host = document.createElement('video-pins');
  host.popover = 'manual';
  host.style.cssText = 'all: initial; position: fixed; inset: 0; width: 100vw; height: 100vh; margin: 0; padding: 0; border: 0; background: transparent; pointer-events: none; overflow: visible; z-index: 2147483647;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    .layer { position: absolute; inset: 0; transition: opacity .2s; }
    .layer.hidden { opacity: 0; } .layer.hidden button { pointer-events: none; }
    .track { position: absolute; height: 3px; margin-top: -1.5px; border-radius: 2px; background: rgba(255, 255, 255, .35); box-shadow: 0 0 0 1px rgba(0, 0, 0, .25); display: none; }
    /* The button is an invisible 20 x 30 grab area, so a shaky hand stays on the pin (not the site's bar under it); the glow is drawn inside. */
    button { all: unset; position: absolute; width: 20px; height: 30px; margin: -15px 0 0 -10px; cursor: pointer; pointer-events: auto; }
    button::before { content: ''; position: absolute; left: 7px; top: 7px; width: 6px; height: 16px; border-radius: 3px;
      background: linear-gradient(#fff7cc, #ffc93d); box-shadow: 0 0 6px 2px rgba(255, 200, 60, .9), 0 0 16px 5px rgba(255, 160, 40, .45), 0 0 0 1px rgba(80, 40, 0, .35);
      transition: scale .15s; }
    button:hover::before, button:focus-visible::before { scale: 1.4; }
    button::after { content: attr(data-label); position: absolute; left: 50%; bottom: calc(100% + 4px); translate: -50% 0; opacity: 0; transition: opacity .12s;
      font: 600 12px/1 system-ui, sans-serif; color: #fff; white-space: nowrap; padding: 6px 9px; border-radius: 8px; background: rgba(20, 20, 24, .85); box-shadow: 0 4px 14px rgba(0, 0, 0, .4); }
    button:hover::after, button:focus-visible::after { opacity: 1; }
    button.new::before { animation: drop .7s cubic-bezier(.2, 1.5, .4, 1); }
    @keyframes drop { 0% { translate: 0 -18px; scale: .3; opacity: 0; } 70% { translate: 0 1px; scale: 1.25; opacity: 1; } 100% { translate: 0 0; scale: 1; } }
    .toast { position: absolute; translate: -50% -100%; margin-top: -18px; padding: 8px 12px; border-radius: 10px; font: 600 13px/1 system-ui, sans-serif; color: #fff; white-space: nowrap;
      background: rgba(20, 20, 24, .85); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); box-shadow: 0 6px 20px rgba(0, 0, 0, .4); opacity: 0; transition: opacity .2s; }
    .toast.on { opacity: 1; }
    .toast b { color: #ffd24d; }
  </style><div class="layer"><div class="track"></div></div><div class="toast"></div>`;
  const layer = root.querySelector('.layer'), track = root.querySelector('.track'), toastEl = root.querySelector('.toast');

  const clock = (t) => { const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = String(Math.floor(t % 60)).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
  const editable = (el) => el?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el?.tagName);

  // The video you're watching: the biggest one on screen, playing ones first.
  function pickVideo() {
    let best = null, most = 0;
    for (const v of document.querySelectorAll('video')) {
      const r = v.getBoundingClientRect(), size = r.width * r.height * (v.paused ? 1 : 2);
      if (r.width > 120 && v.duration > 0 && size > most) { best = v; most = size; }
    }
    return best;
  }
  function keyFor(v) {
    const u = new URL(location.href);
    for (const k of [...u.searchParams.keys()]) if (SKIP.test(k)) u.searchParams.delete(k);
    return `pins:${u.origin}${u.pathname}${u.search}|${Math.round(v.duration)}`; // the length tells apart different videos (and ads) on one page
  }

  // The site's progress bar: a wide, thin slider or "progress" element across the bottom of the player.
  function findBar(v) {
    const vr = v.getBoundingClientRect();
    let box = v.parentElement;
    for (let i = 0; i < 4 && box?.parentElement && box.parentElement.getBoundingClientRect().height < vr.height * 1.5; i++) box = box.parentElement;
    let best = null, bestScore = 0;
    for (const el of box?.querySelectorAll('[role=slider], input[type=range], progress, [aria-valuemax], [class*="progress" i], [class*="seek" i], [class*="scrub" i], [class*="timeline" i]') ?? []) {
      const r = el.getBoundingClientRect();
      if (r.width < vr.width * 0.5 || r.height < 1 || r.height > 60 || r.top < vr.top + vr.height * 0.55 || r.bottom > vr.bottom + 80) continue;
      const score = r.width * (el.matches('[role=slider], input[type=range], [aria-valuemax]') ? 2 : 1) / (1 + r.height / 10);
      if (score > bestScore) { bestScore = score; best = el; }
    }
    return best;
  }
  // Bars are often a tall grab area around a thin visible line (YouTube: 44 px around 3 px). The pins go on the line.
  // The grab area itself can be fully transparent, so whether the controls are showing is judged by the line too.
  function line(el) {
    const r = el.getBoundingClientRect();
    let best = { el, r };
    for (const k of el.querySelectorAll('*')) {
      const q = k.getBoundingClientRect();
      if (q.width >= r.width * 0.9 && q.height >= 1 && q.height <= 8 && q.height < best.r.height) best = { el: k, r: q };
    }
    return best;
  }
  // Sites hide their controls when the mouse is still; the pins hide with them.
  function shown(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let i = 0; el && el !== document.body && i < 14; el = el.parentElement, i++) {
      const cs = getComputedStyle(el);
      if (+cs.opacity < 0.05 || cs.visibility === 'hidden') return false;
    }
    return true;
  }

  // In fullscreen, everything outside the fullscreen element can't be clicked, so the pins move inside it.
  // (A fullscreen <video> can't hold anything; there, clicks are matched to pins by position instead.)
  const home = () => { const fs = document.fullscreenElement; return fs && !(fs instanceof HTMLVideoElement) && !(fs instanceof HTMLIFrameElement) ? fs : document.documentElement; };
  function open() {
    if (host.parentNode !== home()) home().append(host);
    host.style.display = 'block';
    if (!host.matches(':popover-open')) host.showPopover();
  }
  addEventListener('fullscreenchange', () => { if (host.isConnected) { if (host.matches(':popover-open')) host.hidePopover(); draw(); } }); // draw, not open: with no pins there's nothing to bring back

  function draw() {
    host.dataset.count = pins.length; // for the tests
    if (!video || !video.isConnected || (!pins.length && Date.now() > toastUntil)) {
      if (host.matches(':popover-open')) host.hidePopover();
      toastEl.classList.remove('on'); // or the old message would flash up when the layer next opens
      host.style.display = 'none'; // closing isn't enough: the reset in its style beats the browser's own hiding, and the last message would stay
      return;
    }
    open();
    // While you point at a pin, nothing moves or hides. Sites hide their controls when the mouse leaves the player
    // (and over a pin, the mouse has left it); following them would hide the pin under your pointer, show the bar again, and flicker.
    if (onPin) return void toastEl.classList.toggle('on', Date.now() < toastUntil); // but a message still ends on time
    if (!bar?.isConnected || Date.now() - barCheckedAt > 2000) { bar = findBar(video); barCheckedAt = Date.now(); }
    // In fullscreen, only what's inside the fullscreen part is on screen; a bar outside it isn't really there.
    const fs = document.fullscreenElement;
    const onScreen = bar && (!fs || fs.contains(bar)) ? bar : null;
    const vr = video.getBoundingClientRect();
    let x0, width, y, visible;
    if (onScreen) {
      const { el, r } = line(onScreen);
      x0 = r.left; width = r.width; y = r.top + r.height / 2; visible = shown(el);
    } else { // no bar we can find (the browser's own controls): our own slim track along the bottom
      x0 = vr.left + 12; width = vr.width - 24; y = vr.bottom - 10; visible = video.paused || Date.now() < hoverUntil;
    }
    layer.classList.toggle('hidden', !visible || vr.width < 1);
    track.style.display = onScreen ? 'none' : 'block';
    Object.assign(track.style, { left: `${x0}px`, top: `${y}px`, width: `${width}px` });
    const buttons = [...layer.querySelectorAll('button')];
    pins.forEach((t, i) => {
      let b = buttons[i];
      if (!b) { b = document.createElement('button'); layer.append(b); }
      b.dataset.t = t; b.dataset.label = `${clock(t)} · click to jump · right-click removes`;
      b.setAttribute('aria-label', `Pinned moment ${clock(t)}`);
      b.classList.toggle('new', t === justAdded);
      Object.assign(b.style, { left: `${x0 + (width * t) / video.duration}px`, top: `${y}px` });
    });
    buttons.slice(pins.length).forEach((b) => b.remove());
    spots = visible ? pins.map((t) => ({ t, x: x0 + (width * t) / video.duration, y })) : [];
    if (Date.now() < toastUntil) Object.assign(toastEl.style, { left: `${Math.min(Math.max(x0 + (width * video.currentTime) / video.duration, vr.left + 90), vr.right - 90)}px`, top: `${y}px` });
    toastEl.classList.toggle('on', Date.now() < toastUntil);
  }
  // Follow the bar smoothly while pins are on screen; check for a new video a few times a second.
  (function frame() { if (video && pins.length) draw(); requestAnimationFrame(frame); })();
  setInterval(async () => {
    const v = pickVideo(), k = v && Number.isFinite(v.duration) ? keyFor(v) : null;
    if (v !== video || k !== key) {
      video = v; key = k; bar = null; toastUntil = 0; // a message belongs to the video it was about
      pins = k ? ((await chrome.storage.local.get(k))[k] ?? []) : [];
      draw();
    }
  }, 300);
  chrome.storage.onChanged.addListener((c) => { if (key && c[key]) { pins = c[key].newValue ?? []; draw(); } }); // other tabs, other frames

  function toast(html) {
    toastEl.innerHTML = html; toastUntil = Date.now() + 1800; draw();
    setTimeout(draw, 1850);
  }
  const save = () => (pins.length ? chrome.storage.local.set({ [key]: pins }) : chrome.storage.local.remove(key));

  addEventListener('keydown', (e) => {
    if (e.key !== 'p' && e.key !== 'P') return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.repeat || editable(e.composedPath()[0])) return;
    const v = pickVideo();
    if (!v) return; // no video here: leave the key to the page
    e.preventDefault(); e.stopImmediatePropagation();
    if (!Number.isFinite(v.duration)) { video = v; return toast("Live streams can't be pinned"); }
    if (v !== video || keyFor(v) !== key) { video = v; key = keyFor(v); bar = null; }
    onPin = false; // redraw with the new pin
    const t = Math.round(v.currentTime * 10) / 10;
    if (!pins.some((p) => Math.abs(p - t) < 1)) { pins = [...pins, t].sort((a, b) => a - b); save(); }
    justAdded = t;
    toast(`📍 Pinned <b>${clock(t)}</b>`);
  }, true);

  // Everything the mouse does on a pin stays with the pin. Sites like YouTube watch the mouse across the whole page and
  // check its position against their bar, so their seek preview would pop up under the pin. This runs before the page's
  // own scripts (document_start), so stopping the events here keeps them from the site entirely.
  // The pins sit in a closed layer, so a pin is found by position (that also covers a fullscreen <video>, which can't hold the layer).
  const pinAt = (e) => {
    if (e.target !== host && !(document.fullscreenElement instanceof HTMLVideoElement)) return null;
    let best = null;
    for (const p of spots) { const d = Math.abs(e.clientX - p.x); if (d <= 10 && Math.abs(e.clientY - p.y) <= 15 && (!best || d < best.d)) best = { ...p, d }; }
    return best;
  };
  const TYPES = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'auxclick', 'contextmenu',
    'pointermove', 'mousemove', 'pointerover', 'mouseover', 'pointerout', 'mouseout', 'pointerenter', 'mouseenter', 'pointerleave', 'mouseleave'];
  for (const type of TYPES) {
    addEventListener(type, (e) => {
      if (type === 'pointermove' && video) { // the slim track (no site bar) shows while you point at the video
        const r = video.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) hoverUntil = Date.now() + 2500;
      }
      const p = pinAt(e);
      if (/^(pointer|mouse)(move|over)$/.test(type)) onPin = !!p;
      else if (/(out|leave)$/.test(type) && e.target === host && e.relatedTarget !== host) onPin = false; // off the pins (or out of the window)
      if (!p) return;
      e.stopImmediatePropagation();
      if (/down$|^contextmenu$|^dblclick$/.test(type)) e.preventDefault(); // no text selection, no site menu, no fullscreen toggle
      if (type === 'click') video.currentTime = p.t;
      if (type === 'contextmenu') { onPin = false; pins = pins.filter((t) => t !== p.t); save(); toast(`Pin at <b>${clock(p.t)}</b> removed`); }
    }, true);
  }
})();
