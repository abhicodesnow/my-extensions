// On every site while the timer runs: the timer in a corner, and a cover over blocked pages. When time's up: the congrats message.
(() => {
  if (globalThis.lockInPage || !(document.documentElement instanceof HTMLElement)) return;
  globalThis.lockInPage = true;
  const page = document.documentElement;
  const DONE_FOR = 10 * 60000; // a page opened later than this doesn't bring up the congrats any more
  let state = {}, showing = '', closeAt = 0;

  // A popover sits in the top layer, above everything the site draws. Only the parts you can use take clicks.
  document.querySelectorAll('lock-in-timer').forEach((e) => e.remove()); // left by the version before a reload
  const host = document.createElement('lock-in-timer');
  const STYLE = 'all: initial !important; position: fixed !important; inset: 0 !important; width: 100vw !important; height: 100vh !important; display: block !important; background: transparent !important; pointer-events: none !important; overflow: hidden !important; z-index: 2147483647 !important;';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `<style>
    :host { color-scheme: light dark; }
    * { box-sizing: border-box; font-family: system-ui, sans-serif; }
    [hidden] { display: none !important; }
    #timer { position: absolute; margin: 16px; padding: 8px 14px 10px; border-radius: 12px; color: #fff; background: rgba(20, 28, 25, .88); box-shadow: 0 4px 18px rgba(0, 0, 0, .35), 0 0 0 1px rgba(255, 255, 255, .12);
      pointer-events: auto; cursor: grab; user-select: none; touch-action: none; max-width: 220px; }
    #timer.moving { cursor: grabbing; }
    #timer[data-corner^=top] { top: 0; } #timer[data-corner^=bottom] { bottom: 0; } #timer[data-corner$=left] { left: 0; } #timer[data-corner$=right] { right: 0; }
    #timer time { display: block; font-size: 24px; line-height: 1.2; font-weight: 600; font-variant-numeric: tabular-nums; }
    #timer .goal { font-size: 12px; line-height: 1.3; color: #c9d6d0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .bar { height: 3px; margin-top: 6px; border-radius: 2px; background: rgba(255, 255, 255, .2); overflow: hidden; }
    .bar i { display: block; height: 100%; background: #7fd1ab; }
    #blocked { position: absolute; inset: 0; pointer-events: auto; display: grid; place-content: center; justify-items: center; gap: 10px; padding: 24px; text-align: center; font-size: 16px; line-height: 1.5;
      color: light-dark(#1f2933, #e8edf2); background: light-dark(#f4f7f5, #121715); }
    #blocked h1 { margin: 0; font-size: 18px; font-weight: 600; color: light-dark(#2e7d5b, #7fd1ab); overflow-wrap: anywhere; }
    #blocked time { font-size: 72px; line-height: 1.1; font-weight: 300; font-variant-numeric: tabular-nums; }
    #blocked p { margin: 0; max-width: 46ch; color: light-dark(#5b6672, #a3adb8); overflow-wrap: anywhere; }
    #done { position: absolute; inset: 0; display: grid; place-items: center; background: rgba(0, 0, 0, .45); pointer-events: auto; animation: fade .3s; }
    #done div { width: min(380px, 90vw); padding: 28px; border-radius: 18px; text-align: center; color: light-dark(#1f2933, #e8edf2); background: light-dark(#fff, #1c2421); box-shadow: 0 20px 60px rgba(0, 0, 0, .4); animation: rise .5s cubic-bezier(.2, 1.3, .4, 1); }
    #done h1 { margin: 0 0 8px; font-size: 26px; }
    #done p { margin: 0 0 6px; font-size: 15px; line-height: 1.5; overflow-wrap: anywhere; }
    #done .today { color: light-dark(#5b6672, #a3adb8); font-size: 13px; }
    #done button { margin-top: 14px; padding: 9px 22px; border: 0; border-radius: 8px; font-size: 15px; cursor: pointer; color: light-dark(#fff, #14201b); background: light-dark(#2e7d5b, #7fd1ab); }
    #done button:focus-visible { outline: 2px solid light-dark(#2e7d5b, #7fd1ab); outline-offset: 3px; }
    #done i { position: absolute; top: -20px; width: 9px; height: 14px; border-radius: 2px; pointer-events: none; animation: fall linear both; }
    @keyframes fall { to { transform: translateY(110vh) rotate(720deg); } }
    @keyframes fade { from { opacity: 0; } } @keyframes rise { from { transform: translateY(30px) scale(.95); opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { #done i { display: none; } #done, #done div { animation: none; } }
  </style>
  <section id="blocked" hidden><h1></h1><time></time><p></p></section>
  <aside id="timer" hidden title="Drag to another corner. To end it, use the Lock-In extension."><time></time><div class="goal"></div><div class="bar"><i></i></div></aside>
  <section id="done" role="alertdialog" aria-label="Time's up" hidden><div><h1>You did it! 🎉</h1><p class="what"></p><p class="today"></p><button>Close</button></div></section>`;
  const $ = (sel) => root.querySelector(sel), timer = $('#timer'), blocked = $('#blocked'), done = $('#done');
  for (let i = 0; i < 36; i++) {
    const bit = document.createElement('i');
    bit.style.cssText = `left: ${Math.random() * 100}%; background: ${['#ffd24d', '#7fd1ab', '#ff8a80', '#8ab4f8'][i % 4]}; animation-duration: ${2 + Math.random() * 2}s; animation-delay: ${Math.random() * 0.8}s;`;
    done.prepend(bit);
  }

  // In fullscreen, only what's inside the fullscreen part can be clicked, so this moves inside it (a fullscreen <video> can't hold anything).
  const home = () => { const fs = document.fullscreenElement; return fs && !/^(VIDEO|IFRAME)$/.test(fs.tagName) ? fs : page; };
  function show(again) {
    if (host.getAttribute('style') !== STYLE) host.setAttribute('style', STYLE);
    if (host.popover !== 'manual') host.popover = 'manual';
    if (host.parentNode !== home()) home().append(host);
    if (again && host.matches(':popover-open')) host.hidePopover(); // opened again, it's on top of what just went fullscreen
    if (!host.matches(':popover-open')) host.showPopover();
  }

  function update(again) {
    if (!chrome.runtime?.id) { clearInterval(ticking); host.remove(); page.removeAttribute('lock-in-blocked'); return; } // the extension was reloaded or removed
    const left = (state.until ?? 0) - Date.now(), on = left > 0;
    const hit = on ? blockedBy(state.blocked ?? [], location.href, document.title) : undefined;
    const finished = !on && state.done && Date.now() - state.done.at < DONE_FOR ? state.done : null;
    page.toggleAttribute('lock-in-blocked', !!hit);
    showing = hit ? 'blocked' : on ? 'timer' : finished ? 'done' : '';
    blocked.hidden = showing !== 'blocked'; timer.hidden = showing !== 'timer'; done.hidden = showing !== 'done';
    host.dataset.showing = showing; // for the tests
    if (!showing) return void host.remove();
    if (hit) {
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      document.querySelectorAll('video, audio').forEach((m) => m.pause());
      $('#blocked h1').textContent = `“${hit}” is blocked`;
      $('#blocked time').textContent = clock(left);
      $('#blocked p').textContent = state.goal ? `You're here to: ${state.goal}` : 'It opens again when the timer ends.';
    } else if (on) {
      $('#timer time').textContent = clock(left);
      $('#timer .goal').textContent = state.goal ?? ''; $('#timer .goal').hidden = !state.goal;
      $('.bar i').style.width = `${100 - (100 * left) / (state.minutes * 60000)}%`;
      timer.dataset.corner = state.corner ?? 'top-right';
    } else {
      $('.what').textContent = `${finished.minutes} minutes locked in${finished.goal ? `: ${finished.goal}` : ''}.`;
      $('.today').textContent = finished.sessions > 1 ? `That's ${finished.sessions} sessions and ${finished.total} minutes today.` : 'Your first session today. Take a break!';
      // Closes by itself after 20 seconds in front of you: over a fullscreen <video>, Close can't be clicked.
      if (document.visibilityState === 'visible') closeAt ||= Date.now() + 20000;
      if (closeAt && Date.now() > closeAt) close();
    }
    show(again);
  }
  const close = () => chrome.storage.local.remove('done'); // closes it in the other tabs too
  $('#done button').onclick = close;

  // Drag it to any corner; the other tabs follow.
  timer.onpointerdown = (e) => {
    timer.setPointerCapture(e.pointerId); timer.classList.add('moving');
    timer.onpointermove = (m) => { timer.style.transform = `translate(${m.clientX - e.clientX}px, ${m.clientY - e.clientY}px)`; };
    timer.onpointerup = timer.onpointercancel = (u) => {
      timer.onpointermove = timer.onpointerup = timer.onpointercancel = null; timer.classList.remove('moving');
      const r = timer.getBoundingClientRect(); timer.style.transform = '';
      if (u.type === 'pointerup') chrome.storage.local.set({ corner: `${r.top + r.height / 2 < innerHeight / 2 ? 'top' : 'bottom'}-${r.left + r.width / 2 < innerWidth / 2 ? 'left' : 'right'}` });
    };
  };

  const KEYS = ['until', 'minutes', 'goal', 'blocked', 'corner', 'done'];
  chrome.storage.local.get(KEYS).then((s) => { state = s; update(); });
  chrome.storage.onChanged.addListener((c) => {
    if (c.done) closeAt = 0;
    for (const k of KEYS) if (c[k]) state[k] = c[k].newValue;
    update();
  });
  addEventListener('fullscreenchange', () => update(true));
  const ticking = setInterval(update, 500); // also puts it back if the site removed or hid it
})();
