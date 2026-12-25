(() => {
  if (globalThis.spotmarkLoaded) return;
  globalThis.spotmarkLoaded = true;

  const CONTEXT = 60;
  const IGNORED = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA']);
  const squash = (s) => s.replace(/\s+/g, '');
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));

  // ---- Page text -------------------------------------------------------

  // All page text without whitespace, plus where each text node starts in it.
  // Whitespace differs between renders of the same message, so it is ignored.
  function readPage() {
    const nodes = [], starts = [];
    let text = '';
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (IGNORED.has(node.parentElement?.tagName)) continue;
      const part = squash(node.data);
      if (!part) continue;
      nodes.push(node);
      starts.push(text.length);
      text += part;
    }
    return { nodes, starts, text };
  }

  function rangeAt({ nodes, starts }, position) {
    let low = 0, high = starts.length - 1;
    while (low < high) {
      const mid = (low + high + 1) >> 1;
      if (starts[mid] <= position) low = mid; else high = mid - 1;
    }
    const node = nodes[low];
    let left = position - starts[low], offset = 0;
    while (offset < node.data.length && (/\s/.test(node.data[offset]) || left-- > 0)) offset++;
    const range = document.createRange();
    range.setStart(node, offset);
    range.setEnd(node, Math.min(offset + 1, node.data.length));
    return range;
  }

  function blockOf(node) {
    let el = node.parentElement;
    while (el !== document.body && /^(inline|contents)/.test(getComputedStyle(el).display)) el = el.parentElement;
    return el;
  }

  function scrollerOf(el) {
    for (; el && el !== document.body && el !== document.documentElement; el = el.parentElement)
      if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
    return document.scrollingElement;
  }

  function mainScroller() {
    let best = document.scrollingElement;
    let area = best.scrollHeight > best.clientHeight + 1 ? best.clientWidth * best.clientHeight : 0;
    for (const el of document.body.querySelectorAll('*')) {
      const size = el.clientWidth * el.clientHeight;
      if (size > area && el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) {
        best = el;
        area = size;
      }
    }
    return best;
  }

  // ---- Saving ----------------------------------------------------------

  let mouse = null, menu = null;
  addEventListener('pointermove', (e) => { mouse = [e.clientX, e.clientY]; }, { capture: true, passive: true });
  addEventListener('contextmenu', (e) => { menu = [e.clientX, e.clientY]; }, { capture: true, passive: true });

  function textSpot(from) {
    const selection = getSelection();
    let node, offset;
    if (selection.rangeCount && !selection.isCollapsed) {
      ({ startContainer: node, startOffset: offset } = selection.getRangeAt(0));
    } else {
      const [x, y] = (from === 'menu' ? menu : mouse) ?? [innerWidth / 2, innerHeight / 2];
      const caret = document.caretPositionFromPoint(x, y);
      if (!caret) return null;
      ({ offsetNode: node, offset } = caret);
    }
    if (node.nodeType !== Node.TEXT_NODE) {
      node = node.childNodes[offset] ?? node;
      offset = 0;
    }
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    walker.currentNode = node;
    while (node && (node.nodeType !== Node.TEXT_NODE || IGNORED.has(node.parentElement.tagName) || !node.data.slice(offset).trim())) {
      node = walker.nextNode();
      offset = 0;
    }
    if (!node) return null;
    while (offset > 0 && /\S/.test(node.data[offset - 1])) offset--; // start of the word
    return { node, offset };
  }

  function describe({ node, offset }) {
    const page = readPage();
    const block = blockOf(node);
    const at = page.starts[page.nodes.indexOf(node)] + squash(node.data.slice(0, offset)).length;
    const inside = page.nodes.map((n, i) => (block.contains(n) ? i : -1)).filter((i) => i >= 0);
    const first = page.starts[inside[0]];
    const end = page.starts[inside.at(-1) + 1] ?? page.text.length;
    // Near the end of a paragraph, reach back so the quote is long enough to recognise.
    const start = Math.max(first, Math.min(at, end - 20));
    const quote = page.text.slice(start, Math.min(end, start + 100));

    const rest = document.createRange();
    rest.setStart(node, offset);
    rest.setEnd(block, block.childNodes.length);
    const label = (getSelection().toString().trim() || rest.toString()).replace(/\s+/g, ' ').trim().slice(0, 160);
    const box = scrollerOf(node.parentElement);
    return {
      quote, label,
      before: page.text.slice(Math.max(0, start - CONTEXT), start),
      after: page.text.slice(start + quote.length, start + quote.length + CONTEXT),
      ratio: box.scrollTop / box.scrollHeight,
    };
  }

  async function save(from) {
    if (from === 'frame') return toast('This part of the page is embedded from another site, so it can’t be bookmarked.');
    const spot = textSpot(from);
    if (!spot) return toast('There’s no text here to bookmark.');
    const bm = {
      id: `bm:${crypto.randomUUID()}`, created: Date.now(),
      url: location.href, page: pageKey(location.href), title: document.title || location.hostname,
      ...describe(spot),
    };
    try {
      await chrome.storage.local.set({ [bm.id]: bm });
    } catch {
      return toast('The bookmark wasn’t saved. Reload the page and try again.');
    }
    flash(spot.node);
    toast(`Bookmarked “${bm.label.length > 60 ? bm.label.slice(0, 60) + '…' : bm.label}”`);
  }

  // ---- Jumping ---------------------------------------------------------

  // Returns the best match. It is `sure` when all the text on one side agrees
  // too (the other side may have changed), or when a long quote appears once.
  // A partial match is not enough: repeated prompts have similar neighbours.
  function find(bm) {
    const page = readPage();
    let best = null, count = 0;
    for (let i = page.text.indexOf(bm.quote); i >= 0; i = page.text.indexOf(bm.quote, i + 1)) {
      const range = rangeAt(page, i);
      if (!range.getClientRects().length) continue; // hidden copy
      count++;
      let left = 0, right = 0;
      while (left < bm.before.length && page.text[i - left - 1] === bm.before.at(-left - 1)) left++;
      while (right < bm.after.length && page.text[i + bm.quote.length + right] === bm.after[right]) right++;
      const score = left + right;
      if (best && score <= best.score) continue;
      const full = (n, side) => n === side.length && n >= 20;
      const sure = full(left, bm.before) || full(right, bm.after) || score === bm.before.length + bm.after.length;
      // Kept separately: a range moves to the parent when the app redraws its node.
      best = { range, node: range.startContainer, score, sure };
    }
    if (count === 1 && bm.quote.length >= 40) best.sure = true;
    return best;
  }

  // Chats load late, fetch old messages on scroll, or drop messages that are
  // off screen. Wait for the page first, then scroll through it looking.
  async function hunt(bm, signal) {
    const started = Date.now();
    const age = () => Date.now() - started;
    let fallback = null;
    const look = async (ms) => {
      await pause(ms);
      signal.throwIfAborted();
      const hit = find(bm);
      if (hit && !hit.sure) fallback = hit;
      return hit?.sure ? hit : null;
    };

    let hit = await look(0), length = -1, steady = 0;
    while (!hit && steady < 5 && age() < 15000) {
      const now = document.body.textContent.length;
      steady = now === length ? steady + 1 : 0;
      length = now;
      hit = await look(200);
    }
    if (hit) return hit;

    toast('Looking for your bookmark… Scroll or press a key to stop.', 0);
    do {
      const box = mainScroller();
      box.scrollTo({ top: bm.ratio * box.scrollHeight, behavior: 'instant' });
      if ((hit = await look(150))) return hit;
      for (const direction of [-1, 1]) {
        // At the top, allow about two seconds for older messages to arrive.
        for (let stuck = 0; stuck < 8 && age() < 90000;) {
          const { scrollTop, scrollHeight } = box;
          box.scrollBy({ top: direction * box.clientHeight * 0.8, behavior: 'instant' });
          if ((hit = await look(stuck ? 250 : 60))) return hit;
          const moved = Math.abs(box.scrollTop - scrollTop) > 1 || box.scrollHeight !== scrollHeight;
          stuck = moved ? 0 : stuck + 1;
        }
      }
    } while (age() < 15000);
    return fallback?.node.isConnected ? fallback : null;
  }

  function reveal(range) {
    const box = scrollerOf(range.startContainer.parentElement);
    const top = box === document.scrollingElement ? 0 : box.getBoundingClientRect().top;
    const drift = range.getBoundingClientRect().top - top - box.clientHeight * 0.25;
    if (Math.abs(drift) > 4) box.scrollBy({ top: drift, behavior: 'instant' });
  }

  let current = null;
  async function jump(bm) {
    current?.abort();
    const control = current = new AbortController();
    const { signal } = control;
    // The user taking over always wins.
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown'])
      addEventListener(type, (e) => { if (e.isTrusted) control.abort(); }, { capture: true, passive: true, signal });
    try {
      let hit = await hunt(bm, signal);
      if (!hit) return toast('That text isn’t on this page any more. It may have been edited or deleted.');
      toast('');
      hit.node.parentElement.scrollIntoView({ block: 'center', behavior: 'instant' });
      reveal(hit.range);
      flash(hit.node);
      // Images and code blocks above can still change height, so hold the spot.
      for (let i = 0; i < 15; i++) {
        await pause(100);
        signal.throwIfAborted();
        if (!hit.node.isConnected) hit = find(bm) ?? hit;
        if (hit.node.isConnected) reveal(hit.range);
      }
    } catch (e) {
      if (!signal.aborted) throw e;
      if (current === control) toast('');
    } finally {
      control.abort(); // removes the listeners
    }
  }

  // ---- Feedback --------------------------------------------------------

  function flash(node) {
    blockOf(node).animate([{ backgroundColor: '#ffc83d99' }, { backgroundColor: '#ffc83d00' }], { duration: 2200, easing: 'ease-in' });
  }

  let bubble = null, hide = 0;
  function toast(message, ms = 3500) {
    clearTimeout(hide);
    if (!bubble?.isConnected) {
      // Outside <body>, so it is never part of the searched text.
      const host = document.createElement('spotmark-toast');
      const root = host.attachShadow({ mode: 'closed' });
      bubble = document.createElement('div');
      bubble.setAttribute('role', 'status');
      bubble.style.cssText = 'position:fixed;left:50%;bottom:32px;transform:translateX(-50%);z-index:2147483647;max-width:min(520px,calc(100vw - 32px));padding:10px 16px;border-radius:8px;background:#1d1f24;color:#fff;border:1px solid #4a4d55;font:500 14px/1.45 system-ui,sans-serif;pointer-events:none';
      root.append(bubble);
      document.documentElement.append(host);
    }
    bubble.textContent = message;
    bubble.style.visibility = message ? 'visible' : 'hidden';
    if (message && ms) hide = setTimeout(() => toast(''), ms);
  }

  // ---- Messages --------------------------------------------------------

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'save') save(msg.from);
    if (msg.type === 'jump') jump(msg.bm);
  });
  chrome.runtime.sendMessage({ type: 'ready', page: pageKey(location.href) }).then((bm) => { if (bm) jump(bm); });
})();
