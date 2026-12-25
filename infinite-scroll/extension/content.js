// Finds a page's "Next" link and its main list of results, then joins the next page's results on as you scroll.
// Only one page is fetched at a time, when you get near the bottom, and pages far above you are packed away.
(() => {
  if (window.top !== window || globalThis.infiniteScroll) return;
  globalThis.infiniteScroll = true;

  const KEY = `off:${location.host}`;
  const ITEM = new Set(['DIV', 'LI', 'TR', 'TBODY', 'ARTICLE', 'SECTION', 'FIGURE', 'DL', 'A']);
  const STRONG = /^((go to )?next\s*(page|results|set)?(,? page \d+)?\s*[›»>→]?|[›»→]|older\s*(posts|entries)?\s*[›»→]?|weiter|nächste( seite)?|suivante?|siguiente|próxima|successiva|次へ|下一页|다음|अगला)$/i;
  const WEAK = /^(more|>|>>|show more|more results|load more)$/i;
  const PAGEISH = /[?&](p|page|pg|paged|start|offset|from|after|skip|o|s|pn|first)=|\/page\/?\d+|\/p\d+\b|[-_/]\d+\/?$/i;
  let off = false, list, itemTag, last, next, busy = false, finished = false, count = 1, lastTexts, pageNo;
  // What it found, shown when you hover the extension's icon.
  let status = 'still looking at this page';
  const tell = () => chrome.runtime.sendMessage({ off, pages: count, status }).catch(() => {});
  const seen = new Set([location.href.split('#')[0]]);
  const pages = []; // the pages joined so far: { sep, nodes, html, spacer }

  // A link's visible text and its labels (Amazon labels its "2" as "Go to page 2"), any of which can match.
  const labels = (a) => [a.textContent, a.getAttribute('aria-label'), a.getAttribute('title')].map((t) => (t || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  const number = (a) => +(labels(a).find((t) => /^\d{1,4}$/.test(t)) ?? NaN);
  function usable(a, base) {
    const h = a?.getAttribute('href');
    if (!h || /^\s*(#|javascript:|mailto:)/i.test(h)) return null;
    try {
      const u = new URL(h, base); u.hash = '';
      return u.origin === location.origin && !seen.has(u.href) ? u.href : null;
    } catch { return null; }
  }

  // A "1 2 3" bar: its links, and the number of the page you're on.
  function pageBar(doc) {
    const nums = [...doc.querySelectorAll('a[href]')].filter((a) => number(a) > 0);
    for (const a of nums) {
      let box = a.parentElement;
      for (let i = 0; i < 3 && box && box.querySelectorAll('a[href]').length < 3; i++) box = box.parentElement;
      if (!box) continue;
      const cur = [...box.querySelectorAll('*')].find((el) => !el.children.length && /^\d{1,4}$/.test(el.textContent.trim()) &&
        (!el.closest('a[href]') || el.closest('[aria-current], [class*="current" i], [class*="active" i], [class*="selected" i]')));
      if (cur) return { nums, box, page: +cur.textContent.trim() };
    }
    return null;
  }

  // The next page's address, and the link it came from.
  function findNext(doc, base) {
    for (const el of doc.querySelectorAll('link[rel~="next" i][href], a[rel~="next" i][href]')) { const url = usable(el, base); if (url) return { url, el }; }
    const anchors = [...doc.querySelectorAll('a[href]')];
    for (const a of anchors) { if (labels(a).some((t) => t.length < 40 && STRONG.test(t))) { const url = usable(a, base); if (url) return { url, el: a }; } }
    // Numbered pages: the link right after the current page's number.
    const bar = pageBar(doc);
    if (bar) { const after = bar.nums.find((x) => bar.box.contains(x) && number(x) === bar.page + 1), url = usable(after, base); if (url) return { url, el: after }; }
    for (const a of anchors) { if (labels(a).some((t) => WEAK.test(t))) { const url = usable(a, base); if (url && PAGEISH.test(url)) return { url, el: a }; } }
    return null;
  }

  // The main list: big, wide, and made of many similar items, outside menus and footers.
  function findList(nextEl) {
    let best = null, bestScore = 0;
    for (const el of document.body.querySelectorAll('*')) {
      if (el.childElementCount < 3 || el.closest('nav, header, footer, aside, [role=navigation], [role=banner], [role=contentinfo]')) continue;
      const groups = {};
      for (const k of el.children) if (ITEM.has(k.tagName) && !k.contains(nextEl)) (groups[k.tagName] ??= []).push(k);
      const [tag, items] = Object.entries(groups).sort((a, b) => b[1].length - a[1].length)[0] ?? [];
      if (!(items?.length >= 3)) continue;
      const r = el.getBoundingClientRect();
      if (r.height < 150 || r.width < 200) continue;
      // A page layout (header, content, footer) has one part taking most of the space; a list's items are alike in size.
      const heights = items.map((k) => k.getBoundingClientRect().height), total = heights.reduce((s, h) => s + h, 0);
      if (!total || Math.max(...heights) > total / 2) continue;
      const classes = {};
      for (const k of items) classes[k.classList[0] ?? ''] = (classes[k.classList[0] ?? ''] ?? 0) + 1;
      const alike = Math.max(...Object.values(classes)) / items.length;
      const score = r.width * r.height * Math.log(items.length) * Math.log(2 + el.textContent.length / items.length) * alike;
      if (score > bestScore) { bestScore = score; best = { el, tag, items }; }
    }
    return best;
  }

  // A selector for the list that should also find it on the next page.
  function pathOf(el) {
    const parts = [];
    for (; el && el !== document.body; el = el.parentElement) {
      if (el.id && !/\d{3,}/.test(el.id)) { parts.unshift(`#${CSS.escape(el.id)}`); break; }
      parts.unshift(el.tagName.toLowerCase() + [...el.classList].filter((c) => !/\d{2,}|active|current|selected|hover|open|loaded/i.test(c)).slice(0, 3).map((c) => `.${CSS.escape(c)}`).join(''));
    }
    return parts.join(' > ');
  }
  // The kind of item that repeats on the first page (result cards), so one-off blocks like "Related searches" aren't copied.
  const kind = (k) => `${k.tagName}|${k.getAttribute('data-component-type') || k.classList[0] || ''}`;
  let kinds;
  const kids = (el, nextEl) => [...el.children].filter((k) => k.tagName === itemTag && !(nextEl && k.contains(nextEl)) && (!kinds.size || kinds.has(kind(k))));
  function listIn(doc, nextEl) {
    let found = [];
    try { found = [...doc.querySelectorAll(list.path)]; } catch {}
    if (!found.length) found = [...doc.querySelectorAll(list.el.tagName)];
    return found.sort((a, b) => kids(b, nextEl).length - kids(a, nextEl).length)[0];
  }

  // Joined pages come without their scripts, so make links absolute and wake up lazy-loaded images.
  function fixUp(root, base) {
    // Anything that loads or runs code is dropped: it couldn't work on a joined page, and the browser reports each one as an error.
    root.querySelectorAll('script, noscript, template, iframe, frame, object, embed, base, meta, link:not([rel~="stylesheet" i])').forEach((el) => el.remove());
    for (const el of root.querySelectorAll('*')) {
      for (const { name, value } of [...el.attributes]) {
        if (/^on/i.test(name) || (/^(href|src|action|formaction|xlink:href)$/i.test(name) && /^\s*javascript:/i.test(value))) el.removeAttribute(name);
      }
    }
    for (const el of root.querySelectorAll('[href], [src], [srcset], [poster], [action], [data-src], [data-srcset], [data-lazy-src], [data-original]')) {
      for (const at of ['href', 'src', 'poster', 'action', 'data-src', 'data-lazy-src', 'data-original']) {
        const v = el.getAttribute(at);
        if (v && !/^(data:|javascript:|#)/i.test(v)) try { el.setAttribute(at, new URL(v, base).href); } catch {}
      }
      for (const at of ['srcset', 'data-srcset']) {
        const v = el.getAttribute(at);
        if (v) el.setAttribute(at, v.split(/,\s+/).map((part) => { const [u, ...d] = part.trim().split(/\s+/); try { return [new URL(u, base).href, ...d].join(' '); } catch { return part; } }).join(', '));
      }
      const real = el.getAttribute('data-src') || el.getAttribute('data-lazy-src') || el.getAttribute('data-original');
      const src = el.getAttribute('src') || '';
      if (real && (!src || src.startsWith('data:') || /blank|placeholder|spacer|pixel|lazy|loading/i.test(src))) el.setAttribute('src', real);
      if (el.getAttribute('data-srcset') && !el.getAttribute('srcset')) el.setAttribute('srcset', el.getAttribute('data-srcset'));
    }
  }

  // A full-width row of the list's own kind (so tables, lists and grids keep their layout).
  function row(contents) {
    const tag = itemTag === 'A' ? 'div' : itemTag === 'TBODY' ? 'tbody' : itemTag.toLowerCase();
    const outer = document.createElement(tag);
    outer.setAttribute('data-infinite-scroll', '');
    outer.style.cssText = 'grid-column: 1 / -1; flex: 0 0 100%; float: none; clear: both; list-style: none; margin: 0; padding: 0; border: 0; background: none; box-shadow: none; width: auto; max-width: none; min-height: 0;';
    let cell = outer;
    if (tag === 'tr' || tag === 'tbody') {
      const tr = tag === 'tr' ? outer : outer.appendChild(document.createElement('tr'));
      cell = tr.appendChild(document.createElement('td')); cell.colSpan = 1000; cell.style.cssText = 'padding: 0; border: 0;';
    }
    if (contents) cell.appendChild(contents);
    return outer;
  }
  function separator(n, url) {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `<style>
      .bar { display: flex; align-items: center; gap: 14px; margin: 22px 0; font: 600 12px/1 system-ui, sans-serif; letter-spacing: .08em; text-transform: uppercase; color: inherit; opacity: .6; }
      .bar::before, .bar::after { content: ''; flex: 1; height: 1px; background: currentColor; opacity: .35; }
      a { color: inherit; text-decoration: none; white-space: nowrap; } a:hover { text-decoration: underline; }
    </style><div class="bar"><a></a></div>`;
    const a = root.querySelector('a');
    a.href = url;
    const el = row(host);
    el.say = (text) => { a.textContent = text; el.setAttribute('data-infinite-scroll', text); };
    el.say(`Loading page ${n}…`);
    return el;
  }

  // The results in a fetched or framed page, or the reason there are none.
  function take(doc, base) {
    const after = findNext(doc, base), box = listIn(doc, after?.el);
    const items = box ? kids(box, after?.el) : [];
    if (!items.length) return { why: "the results didn't show up" };
    // Stop only if every result is one we already have (one promoted item at the top of each page doesn't count).
    if (items.every((k) => lastTexts.has(k.textContent.trim()))) return { why: 'the site sent the same results again' };
    fixUp(box, base);
    return { items, after, page: pageBar(doc)?.page };
  }

  async function viaFetch(url) {
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) return { why: `the site refused (${res.status})` };
    const doc = new DOMParser().parseFromString(new TextDecoder(document.characterSet).decode(await res.arrayBuffer()), 'text/html');
    const base = doc.querySelector('base[href]') ? new URL(doc.querySelector('base[href]').getAttribute('href'), url).href : url;
    return take(doc, base);
  }

  // Loads the page the way a visit would, so bot checks pass and the site's scripts draw the results.
  // Sandboxed: it can't redirect your tab or open popups. Its videos are muted, and it's removed right after.
  async function viaFrame(url) {
    const f = document.createElement('iframe');
    f.sandbox = 'allow-scripts allow-same-origin';
    f.style.cssText = 'position: fixed; left: -10000px; top: 0; width: 1280px; height: 1000px; visibility: hidden; pointer-events: none;';
    let loaded = false;
    f.onload = () => (loaded = true);
    f.src = url;
    document.documentElement.append(f);
    let got = { why: "the page didn't load" }, settled = -1;
    try {
      for (let i = 0; i < 24; i++) { // up to 12 s
        await new Promise((r) => setTimeout(r, 500));
        let d;
        try { d = f.contentDocument; } catch {}
        if (!d) { got = { why: "the site doesn't allow it" }; if (loaded) break; continue; } // blocked from framing, or sent elsewhere
        d.querySelectorAll('video, audio').forEach((m) => { m.muted = true; m.pause(); });
        if (d.readyState === 'loading' || d.URL === 'about:blank') continue;
        got = take(d, d.baseURI);
        // Wait until the page has finished drawing: loaded, and the same number of results twice in a row.
        if (got.items && d.readyState === 'complete' && got.items.length === settled) { got.items = got.items.map((k) => document.importNode(k, true)); break; }
        settled = got.items?.length;
      }
    } finally { f.remove(); }
    return got;
  }

  async function loadNext() {
    if (busy || finished || off || !next) return;
    busy = true;
    const url = next.url;
    let n = (pageNo ?? count) + 1;
    seen.add(url);
    const sep = separator(n, url);
    last.after(sep);
    try {
      let got = await viaFetch(url).catch(() => ({ why: 'the request failed' }));
      if (!got.items) got = await viaFrame(url);
      if (got.items) {
        n = got.page ?? n;
        const nodes = got.items.map((k) => (k.ownerDocument === document ? k : document.adoptNode(k)));
        sep.after(...nodes);
        sep.say(`Page ${n}`);
        lastTexts = new Set(nodes.map((k) => k.textContent.trim()));
        pages.push({ sep, nodes, html: null, spacer: null });
        last = nodes.at(-1); count++; pageNo = n; next = got.after;
        if (!next) finished = true;
        status = `joined ${count - 1} page${count > 2 ? 's' : ''}${finished ? ', that was the last one' : ''}`;
      } else {
        sep.say(`Open page ${n} · ${got.why}`); finished = true; // the link still works the normal way
        status = `couldn't join page ${n}: ${got.why}`;
      }
    } catch (e) { // a surprise: say so on the line instead of stopping silently
      sep.say(`Open page ${n} · error: ${e.message}`); finished = true; status = `error on page ${n}: ${e.message}`;
    } finally { busy = false; tell(); setTimeout(check, 300); }
  }

  // Keeps about three screens of pages below you loaded, and packs away pages far above or below.
  function check() {
    if (!list) return;
    const vh = innerHeight;
    if (last.getBoundingClientRect().bottom < vh * 3) loadNext();
    for (const p of pages.slice(0, -1)) {
      if (!p.html) {
        const top = p.sep.getBoundingClientRect().bottom, bottom = p.nodes.at(-1).getBoundingClientRect().bottom;
        if (bottom < -4 * vh || top > 6 * vh) {
          p.html = p.nodes.map((k) => k.outerHTML).join('');
          p.spacer = row();
          p.spacer.style.height = `${bottom - top}px`; p.spacer.style.visibility = 'hidden';
          p.nodes[0].before(p.spacer); p.nodes.forEach((k) => k.remove()); p.nodes = null;
        }
      } else {
        const r = p.spacer.getBoundingClientRect();
        if (r.bottom > -2 * vh && r.top < 3 * vh) {
          const t = document.createElement('template'); t.innerHTML = p.html;
          p.nodes = [...t.content.children]; p.spacer.replaceWith(...p.nodes); p.html = null; p.spacer = null;
        }
      }
    }
  }

  function start() {
    if (list || off || !document.body) return;
    next = findNext(document, location.href);
    if (!next) { status = 'no "Next" link or page numbers found on this page'; return tell(); }
    const found = findList(next.el);
    if (!found) { next = null; status = 'found the next page, but not the list of results'; return tell(); }
    const tally = {};
    for (const k of found.items) tally[kind(k)] = (tally[kind(k)] ?? 0) + 1;
    kinds = new Set(Object.keys(tally).filter((k) => tally[k] >= 2));
    const results = found.items.filter((k) => !kinds.size || kinds.has(kind(k)));
    // New pages go right after the last result, not after whatever block comes last in the list.
    list = { el: found.el, path: pathOf(found.el) }; itemTag = found.tag; last = results.at(-1);
    lastTexts = new Set(results.map((k) => k.textContent.trim())); pageNo = pageBar(document)?.page;
    status = `found ${results.length} results; the next page joins when you scroll near the end`; tell();
    let queued = false;
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; check(); }); } }, { passive: true });
    check();
  }

  chrome.storage.local.get(KEY).then((s) => {
    off = !!s[KEY];
    if (off) { status = 'turned off for this site'; tell(); }
    for (const ms of [0, 1500, 4000]) setTimeout(start, ms); // some sites draw their page numbers a little later
  });
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg !== 'toggle') return;
    off = !off;
    chrome.storage.local.set({ [KEY]: off });
    status = off ? 'turned off for this site' : list ? 'on again' : status;
    if (!off) { start(); check(); }
    reply({ off, pages: count, status });
  });
})();
