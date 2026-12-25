// A jump-list of your prompts on the right edge of ChatGPT, Claude and Gemini chats.
// Long chats keep only the messages near you on the page, so prompts are remembered as they appear, and jumping to one
// that isn't on the page scrolls to where it was and waits for the site to bring it back.
(() => {
  if (globalThis.promptMinimap) return;
  globalThis.promptMinimap = true;

  // Several generations of each site's markup are in use at once. If a site changes, this is the part to update.
  const SITES = {
    chatgpt: {
      user: '[data-message-author-role="user"], [data-content-search-unit-key$=":user"], [data-message-role="user"]',
      reply: '[data-message-author-role="assistant"], [data-content-search-unit-key$=":assistant"], [data-message-role="assistant"]',
      text: '[data-user-message-copy], .whitespace-pre-wrap',
    },
    claude: { user: '[data-testid="user-message"]', reply: '[data-testid="assistant-message"], .font-claude-response', text: 'p' },
    gemini: {
      user: 'user-query, section[data-test-id="user-query"]', reply: 'model-response, section[data-test-id="model-response"]',
      text: '.query-text-line, [data-testid="user-prompt-content"] p', older: true, // older messages load only when you reach the top
    },
  };
  const site = SITES[/claude/.test(location.hostname) ? 'claude' : /gemini/.test(location.hostname) ? 'gemini' : 'chatgpt'];
  const SHELLS = '[data-turn-id-container], [data-turn-key]'; // ChatGPT keeps an empty one of these for every message it takes off the page
  const ID_ATTRS = ['data-message-id', 'data-content-search-unit-key', 'data-turn-key', 'data-turn-id', 'data-rs-index', 'data-index', 'id'];

  let path = location.pathname;
  let prompts = [];        // every prompt known in this chat, in order: { id, text, y } (y: last known place in the chat)
  let complete = false;    // the whole chat has been swept
  let activeId = null, scroller = null, busy = null, open = false, pinned = false;
  let leftovers = null;    // messages still on the page from the chat you just left

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const outermost = (els) => els.filter((el) => !els.some((o) => o !== el && o.contains(el)));
  const onPage = () => outermost([...document.querySelectorAll(site.user)]);

  function textOf(el) {
    const parts = outermost([...el.querySelectorAll(site.text)]);
    const text = (parts.length ? parts.map((p) => p.textContent).join(' ') : el.textContent).replace(/\s+/g, ' ').trim();
    return text.slice(0, 300) || 'Image or file';
  }
  // A name for the message that survives being removed and put back: its own id, or that of the block holding only it.
  // shortcut: without any id, repeats of the same text are told apart by counting those on the page, which is only right if the site keeps them all there.
  const shellId = (s) => `shell=${s.getAttribute('data-turn-id-container') ?? s.getAttribute('data-turn-key')}`;
  function idOf(el, text, sameBefore, alone = site.user) {
    const only = (e) => e === el || e.querySelectorAll(alone).length === 1, shell = el.closest(SHELLS);
    if (shell && only(shell)) return shellId(shell);
    for (let e = el; e && e !== document.body && only(e); e = e.parentElement) {
      for (const a of ID_ATTRS) { const v = e.getAttribute(a); if (v && (a !== 'id' || /^[\w-]*\d[\w-]*$/.test(v))) return `${a}=${v}`; } // not "root", nor ":r5:", which changes on each render
    }
    return `text=${text}#${sameBefore}`;
  }

  // --- Scrolling. Some chats scroll from the bottom up (column-reverse, with negative positions); at() and go() hide that.
  function findScroller() {
    if (scroller?.isConnected && scroller.clientHeight && scroller !== document.scrollingElement) return scroller; // the page itself is only a stand-in until the chat is drawn
    for (let e = document.querySelector(site.user)?.parentElement; e && e !== document.body; e = e.parentElement) {
      if (/auto|scroll|overlay/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 4) return (scroller = e);
    }
    return document.scrollingElement;
  }
  const view = () => (scroller && scroller !== document.scrollingElement ? scroller.getBoundingClientRect() : { top: 0, bottom: innerHeight, right: document.documentElement.clientWidth, height: innerHeight });
  const end = () => scroller.scrollHeight - scroller.clientHeight;
  const reversed = () => getComputedStyle(scroller).flexDirection === 'column-reverse';
  const at = () => (reversed() ? end() + scroller.scrollTop : scroller.scrollTop);
  const go = (y) => scroller.scrollTo({ top: Math.max(0, Math.min(end(), y)) - (reversed() ? end() : 0), behavior: 'instant' });

  // --- Remembering
  function collect() {
    scroller = findScroller();
    const top = view().top, pos = at(), seenTexts = {};
    let now = onPage().map((el) => {
      const text = textOf(el), n = (seenTexts[text] = (seenTexts[text] ?? -1) + 1);
      return { el, id: idOf(el, text, n), text, y: el.getBoundingClientRect().top - top + pos };
    });
    if (leftovers) {
      const fresh = now.filter((m) => leftovers.get(m.el) !== m.text);
      if (fresh.length || Date.now() > leftovers.until) leftovers = null; // the new chat has arrived
      now = fresh;
    }
    const shells = new Map([...document.querySelectorAll(SHELLS)].map((el, i) => [shellId(el), { el, i }]));
    const known = new Set(prompts.map((p) => p.id)), moved = new Map(now.filter((m) => known.has(m.id)).map((m) => [m.id, m]));
    let shift = 0; // when content above grows, everything below it moves by the same amount
    for (const p of prompts) {
      const m = moved.get(p.id), shell = shells.get(p.id)?.el;
      const y = m ? m.y : shell ? shell.getBoundingClientRect().top - top + pos : p.y + shift;
      shift = y - p.y; p.y = y;
      if (m) p.text = m.text;
    }
    now.forEach((m, i) => {
      if (moved.has(m.id)) return;
      // New: goes between its neighbours on the page; if there are other known prompts in between, by position.
      const find = (id) => prompts.findIndex((p) => p.id === id);
      let k = i ? find(now[i - 1].id) + 1 : 0;
      const after = now.slice(i + 1).map((n) => find(n.id)).find((j) => j >= 0) ?? prompts.length;
      while (k < after && prompts[k].y < m.y) k++;
      prompts.splice(k, 0, { id: m.id, text: m.text, y: m.y });
    });
    // Where the site itself says what the order is (ChatGPT's shells, Claude's row numbers), that settles it.
    const rank = (p) => shells.get(p.id)?.i ?? (/^data-(rs-)?index=\d+$/.test(p.id) ? +p.id.split('=')[1] : NaN);
    if (prompts.every((p) => rank(p) >= 0)) prompts.sort((a, b) => rank(a) - rank(b));
    // At the very end of the chat, anything we remember after the last prompt is gone (edited, or another branch).
    if (now.length && !busy && end() - at() < 4) prompts.length = prompts.findIndex((p) => p.id === now.at(-1).id) + 1;
    return now;
  }
  const mounted = (id) => collect().find((m) => m.id === id)?.el;

  const key = () => `prompt-minimap:${path}`;
  function remember() { try { sessionStorage.setItem(key(), JSON.stringify({ prompts, complete })); } catch {} } // full or blocked: just not remembered
  function recall() { try { ({ prompts, complete } = JSON.parse(sessionStorage.getItem(key())) ?? { prompts: [], complete: false }); } catch { prompts = []; complete = false; } }

  const boxes = () => [...document.querySelectorAll(`${site.user}, ${site.reply}`)].map((e) => e.getBoundingClientRect()).filter((r) => r.height);
  // Waits until there are messages on the screen after a scroll (the site needs a moment to put them back).
  async function loaded() { for (let i = 0; i < 20; i++) { await sleep(30); const v = view(); if (i && boxes().some((r) => r.bottom > v.top && r.top < v.bottom)) return; } }

  // Are there parts of the chat we haven't seen? (An empty stretch before the first or after the last message on the page.)
  function unseen() {
    if (complete || !scroller || end() < 5) return false;
    if (site.older) return true;
    const all = boxes(), start = view().top - at(), h = view().height;
    if (!all.length) return false;
    return Math.min(...all.map((r) => r.top)) - start > h || start + scroller.scrollHeight - Math.max(...all.map((r) => r.bottom)) > h * 1.5;
  }

  // --- Jumping. Scrolling yourself (wheel, touch, keys) always wins and stops it.
  function start(kind) { const job = { kind, stop: false }; if (busy) busy.stop = true; busy = job; render(); return job; }
  function finish(job) { if (busy === job) { busy = null; refresh(); if (!pinned && !box.matches(':hover')) setOpen(false); } }
  for (const type of ['wheel', 'touchmove', 'keydown']) addEventListener(type, (e) => { if (busy && !e.composedPath().includes(host)) busy.stop = true; }, { passive: true, capture: true });

  async function jump(id) {
    const job = start('jump');
    const el = await bringBack(id, job);
    if (el) {
      activeId = id; render();
      el.animate([{ outline: '2px solid #7aa7ff', outlineOffset: '6px', borderRadius: '14px' }, { outline: '2px solid transparent', outlineOffset: '10px', borderRadius: '14px' }], { duration: 1400, easing: 'ease-out' });
      // Messages above may still be loading and pushing it around: keep it in place for a moment.
      for (let i = 0; i < 8 && !job.stop; i++) { await sleep(90); const e = mounted(id); if (e) place(e); }
    } else if (!job.stop) prompts = prompts.filter((p) => p.id !== id); // it no longer exists
    finish(job);
    return !!el;
  }
  const place = (el) => { const off = el.getBoundingClientRect().top - view().top - 84; if (Math.abs(off) > 3) go(at() + off); }; // 84: clear of the site's top bar
  async function bringBack(id, job) {
    let dir = 0, stuck = 0;
    for (let i = 0; i < 60 && !job.stop; i++) {
      const el = mounted(id);
      if (el) { place(el); return el; }
      const k = prompts.findIndex((p) => p.id === id);
      if (k < 0) return null;
      const here = onPageIndexes(), before = at();
      if (i === 0) go(prompts[k].y - 84);
      else {
        // Compare with the prompts that are on the page to know which way to go.
        if (here.length) { if (k < here[0]) dir = -1; else if (k > here.at(-1)) dir = 1; else return null; }
        else dir ||= Math.sign(prompts[k].y - before) || -1;
        go(before + dir * view().height * 0.8);
      }
      await loaded();
      stuck = at() === before ? stuck + 1 : 0;
      if (stuck > 8) return null; // at an end, and it isn't there
    }
    return null;
  }
  const onPageIndexes = () => { const ids = new Set(collect().map((m) => m.id)); return prompts.flatMap((p, i) => (ids.has(p.id) ? [i] : [])); };

  // --- The sweep: walk up the whole chat once, then return to where you were.
  // It holds on to the topmost message reached so far and puts it low on the screen, so the site loads what's above. Only messages
  // that connect to it without a gap count: a message can grow a lot when it loads and push others away before they were ever there.
  async function sweep() {
    collect();
    const job = start('sweep'), wasAtEnd = end() - at() < 4, from = activeId, offset = at() - (prompts.find((p) => p.id === from)?.y ?? 0);
    const every = `${site.user}, ${site.reply}`, before = [...prompts];
    const nameOf = (el) => idOf(el, el.textContent.slice(0, 200), 0, every);
    let found = [], held = null, lost = 0, idle = 0; // found: { id, text, up } (up: distance from the end of the chat, which stays true while things load above)
    for (let i = 0; i < 4; i++) { go(end()); await sleep(70); }
    while (!job.stop) {
      const v = view(), pos = at();
      const all = outermost([...document.querySelectorAll(every)]).map((el) => ({ el, r: el.getBoundingClientRect() })).filter((m) => m.r.height).sort((a, b) => a.r.top - b.r.top);
      const k = held ? all.findLastIndex((m) => nameOf(m.el) === held) : all.length - 1;
      if (k < 0) { // pushed off the page: it's further down (or nothing has loaded yet)
        if (++lost > 60) { held = null; lost = 0; }
        go(pos + v.height * (held && lost % 3 ? 0.6 : 0)); await sleep(50); continue;
      }
      lost = 0;
      let t = k;
      while (t > 0 && all[t - 1].r.bottom > all[t].r.top - 200) t--;
      for (let i = k; i >= t; i--) {
        const { el, r } = all[i];
        if (!el.matches(site.user)) continue;
        const text = textOf(el), id = idOf(el, text, 0);
        if (!found.some((p) => p.id === id)) found.unshift({ id, text, up: scroller.scrollHeight - (r.top - v.top + pos) });
      }
      idle = held === (held = nameOf(all[t].el)) ? idle + 1 : 0;
      prompts = [...before.filter((p) => !found.some((f) => f.id === p.id)), ...found.map((p) => ({ ...p, y: scroller.scrollHeight - p.up }))];
      render();
      const off = all[t].r.top - (v.top + v.height * 0.8);
      if (Math.abs(off) > 3) go(pos + off);
      if (at() !== pos) idle = 0;
      if (idle > (at() > 2 ? 20 : site.older ? 40 : 8)) { // nothing more came
        if (at() < 2) { complete = true; prompts = prompts.slice(-found.length); break; }
        go(pos - v.height * 0.8); held = null; idle = 0; // a stretch without messages we recognise: step over it
      }
      await sleep(40);
    }
    if (!job.stop) {
      if (wasAtEnd) for (let i = 0; i < 5; i++) { go(end()); await sleep(80); }
      else if (from && (await bringBack(from, job))) go(prompts.find((p) => p.id === from).y + offset);
    }
    finish(job);
  }

  // --- Looks. Built without innerHTML, which these sites' security rules may forbid.
  const host = document.createElement('prompt-minimap');
  host.style.cssText = 'all: initial; position: fixed; z-index: 45; display: none;';
  const root = host.attachShadow({ mode: 'open' });
  const css = new CSSStyleSheet();
  css.replaceSync(`
    * { box-sizing: border-box; }
    .box { --fg: #1f2328; --dim: #6b7280; --bg: rgba(255,255,255,.86); --line: rgba(0,0,0,.1); --hover: rgba(0,0,0,.06); --tick: rgba(0,0,0,.24); --accent: #3b6ef6;
      position: relative; font: 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; color: var(--fg); }
    .box.dark { --fg: #ececf1; --dim: #9a9aa6; --bg: rgba(38,38,42,.86); --line: rgba(255,255,255,.12); --hover: rgba(255,255,255,.08); --tick: rgba(255,255,255,.28); --accent: #8ab0ff; }
    button { all: unset; box-sizing: border-box; cursor: pointer; }
    button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
    .rail { display: flex; flex-direction: column; align-items: flex-end; justify-content: center; max-height: 60vh; min-height: 44px; padding: 8px 6px; border-radius: 10px; transition: opacity .15s; }
    .rail i { flex: 0 1 10px; min-height: 2px; display: flex; align-items: center; justify-content: flex-end; }
    .rail i::after { content: ''; width: 14px; height: 2px; border-radius: 2px; background: var(--tick); transition: width .18s, background .18s; }
    .rail i.on::after { width: 24px; background: var(--accent); }
    .box.open .rail { opacity: 0; pointer-events: none; }
    .panel { position: absolute; right: 0; top: 50%; width: 300px; max-width: 80vw; max-height: 70vh; display: flex; flex-direction: column; border-radius: 16px; overflow: hidden;
      background: var(--bg); -webkit-backdrop-filter: blur(20px) saturate(160%); backdrop-filter: blur(20px) saturate(160%); border: 1px solid var(--line); box-shadow: 0 16px 48px rgba(0,0,0,.22);
      visibility: hidden; opacity: 0; transform: translate(10px, -50%) scale(.98); transform-origin: right center; transition: opacity .16s, transform .2s cubic-bezier(.2,.9,.3,1), visibility 0s .2s; }
    .box.open .panel { visibility: visible; opacity: 1; transform: translate(0, -50%); transition-delay: 0s; }
    header { display: flex; align-items: center; gap: 8px; padding: 10px 8px 8px 14px; font-weight: 650; }
    header span { flex: 1; } header small { font-weight: 500; font-size: 12px; color: var(--dim); }
    .pin { padding: 3px 9px; border-radius: 99px; font-size: 12px; font-weight: 550; color: var(--dim); } .pin:hover { background: var(--hover); color: var(--fg); } .pin[aria-pressed=true] { background: var(--accent); color: var(--bg); }
    .find { margin: 0 8px 6px; padding: 7px 10px; border-radius: 10px; border: 1px dashed var(--line); color: var(--accent); font-weight: 550; text-align: center; } .find:hover { background: var(--hover); } .find[hidden] { display: none; }
    ol { list-style: none; margin: 0; padding: 0 6px 8px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
    li button { display: flex; gap: 10px; width: 100%; padding: 7px 8px; border-radius: 10px; position: relative; }
    li button:hover { background: var(--hover); }
    li b { flex: none; min-width: 18px; text-align: right; font-weight: 500; font-size: 11.5px; line-height: 18px; color: var(--dim); font-variant-numeric: tabular-nums; }
    li p { margin: 0; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
    li .on { background: var(--hover); } li .on p { font-weight: 600; } li .on b { color: var(--accent); font-weight: 700; }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }`);
  root.adoptedStyleSheets = [css];
  const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
  const count = h('small'), list = h('ol'), rail = h('button', { className: 'rail', ariaLabel: 'Your prompts in this chat' });
  const pin = h('button', { className: 'pin', textContent: 'Pin', title: 'Keep this list open' });
  const find = h('button', { className: 'find' });
  const panel = h('div', { className: 'panel', role: 'navigation', ariaLabel: 'Your prompts' }, h('header', {}, h('span', {}, 'Your prompts ', count), pin), find, list);
  const box = h('div', { className: 'box' }, rail, panel);
  root.append(box);

  let closing;
  function setOpen(on) { clearTimeout(closing); if (open === on) return; open = on; render(); if (on) list.querySelector('.on')?.scrollIntoView({ block: 'center' }); }
  box.addEventListener('pointerenter', (e) => e.pointerType !== 'touch' && setOpen(true));
  box.addEventListener('pointerleave', () => { clearTimeout(closing); if (!pinned && !busy) closing = setTimeout(() => setOpen(false), 250); });
  rail.addEventListener('click', () => setOpen(true));
  root.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pinned) { setOpen(false); rail.focus(); } });
  pin.addEventListener('click', () => { pinned = !pinned; try { localStorage.setItem('prompt-minimap:pinned', pinned ? '1' : ''); } catch {} render(); });
  find.addEventListener('click', () => { if (busy?.kind === 'sweep') busy.stop = true; else sweep(); });
  list.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) jump(b.dataset.id); });

  let drawn = '';
  function render() {
    const sweeping = busy?.kind === 'sweep', more = sweeping || unseen();
    const show = prompts.length > 1 || (prompts.length === 1 && more);
    host.style.display = show ? 'block' : 'none';
    if (!show) return;
    if (!host.isConnected) document.documentElement.append(host);
    const v = view(); // next to the chat's own right edge, so it stays clear of side panels and the scroll bar
    host.style.right = `${Math.max(0, document.documentElement.clientWidth - v.right) + 14}px`;
    host.style.top = `${v.top + v.height / 2}px`; host.style.transform = 'translateY(-50%)';
    box.classList.toggle('open', open || pinned); box.classList.toggle('dark', isDark());
    pin.setAttribute('aria-pressed', pinned); pin.textContent = pinned ? 'Pinned' : 'Pin';
    count.textContent = prompts.length + (more && !sweeping ? '+' : '');
    find.hidden = !more; find.textContent = sweeping ? 'Looking through the chat… (stop)' : 'Find earlier prompts';
    const sig = JSON.stringify(prompts.map((p) => [p.id, p.text]));
    if (sig !== drawn) {
      drawn = sig;
      list.replaceChildren(...prompts.map((p, i) => { const b = h('button', { title: p.text }, h('b', {}, String(i + 1)), h('p', {}, p.text)); b.dataset.id = p.id; return h('li', {}, b); }));
      rail.replaceChildren(...prompts.map(() => h('i')));
    }
    prompts.forEach((p, i) => { const on = p.id === activeId; list.children[i].firstChild.classList.toggle('on', on); rail.children[i].classList.toggle('on', on); });
  }
  function isDark() {
    for (let e = scroller; e; e = e.parentElement) {
      const c = getComputedStyle(e).backgroundColor.match(/[\d.]+/g)?.map(Number);
      if (c && (c[3] ?? 1) > 0.5 && /^rgb/.test(getComputedStyle(e).backgroundColor)) return c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11 < 128;
    }
    return matchMedia('(prefers-color-scheme: dark)').matches;
  }

  // --- Keeping up with the page
  function refresh() {
    if (location.pathname !== path) {
      const wasChat = prompts.length && /[\w-]{8,}/.test(path); // "/" turning into "/c/abc" is the same chat getting its address
      if (busy) busy.stop = true;
      path = location.pathname;
      if (wasChat) { leftovers = new Map(onPage().map((el) => [el, textOf(el)])); leftovers.until = Date.now() + 8000; }
      recall(); activeId = null; scroller = null;
    }
    const now = collect();
    // The prompt you're reading under: the last one above the upper third of the screen.
    const line = view().top + view().height / 3, above = now.filter((m) => m.el.getBoundingClientRect().top < line).at(-1);
    if (above) activeId = above.id;
    else if (now.length) { const i = prompts.findIndex((p) => p.id === now[0].id); activeId = prompts[Math.max(0, i - 1)]?.id; }
    if (!prompts.some((p) => p.id === activeId)) activeId = prompts[0]?.id ?? null;
    if (prompts.length) remember();
    render();
  }
  let due = 0;
  const soon = () => { due ||= setTimeout(() => { due = 0; if (!busy) refresh(); }, 200); };
  new MutationObserver(soon).observe(document.body, { childList: true, subtree: true });
  addEventListener('scroll', soon, { passive: true, capture: true });
  addEventListener('resize', soon);
  setInterval(() => location.pathname !== path && refresh(), 400);
  try { pinned = !!localStorage.getItem('prompt-minimap:pinned'); } catch {}
  recall();
  refresh();
})();
