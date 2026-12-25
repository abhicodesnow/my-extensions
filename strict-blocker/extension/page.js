// Catches what the address alone doesn't show: the title, the text, adult labels, and pages that change without loading.
(() => {
  if (globalThis.strictBlocker || !(document.documentElement instanceof HTMLElement)) return;
  globalThis.strictBlocker = true;
  const page = document.documentElement, REDDIT = /(^|\.)reddit\.com$/.test(location.hostname);
  let state = {}, seen = '', left = false, readAt = 0, reads = 0;

  // Many adult sites label themselves for parental filters: "RTA-5042-1996-1400-1577-RTA", "adult" or "mature".
  const labelled = () => [...document.querySelectorAll('meta[name="rating" i], meta[http-equiv="rating" i]')].some((m) => /rta-5042|adult|mature|restricted/i.test(m.content));

  // Pictures are judged by what the site itself says about them: the description, the caption, and the name in the link.
  const judged = new WeakMap();
  function pictures() {
    if (!state.adult) return false;
    let told = 0, bad = 0;
    for (const m of document.querySelectorAll('img, video')) {
      const link = m.closest('a');
      const caption = [m.alt, m.title, m.ariaLabel, link?.title, link?.ariaLabel, link?.pathname?.split('/').at(-1), m.closest('figure')?.querySelector('figcaption')?.textContent].filter(Boolean).join(' | ');
      if (judged.get(m)?.caption !== caption) { judged.set(m, { caption, bad: !!caption && caption.split(' | ').some(explicitPicture) }); m.toggleAttribute('strict-hide', judged.get(m).bad); }
      if (caption) told++;
      if (judged.get(m).bad) bad++;
    }
    return bad >= 5 && bad >= told * 0.4; // most of the page is like this
  }
  let waiting = false; // new pictures are checked before they're drawn
  new MutationObserver(() => { if (state.adult && !waiting) { waiting = true; requestAnimationFrame(() => { waiting = false; if (chrome.runtime?.id && pictures()) leave({ adult: true }); }); } })
    .observe(page, { subtree: true, childList: true, attributes: true, attributeFilter: ['alt', 'src'] });

  // Reddit: is this post, community or profile marked 18+? Reddit's own answer, plus what the page shows.
  const asked = new Map();
  async function reddit18() {
    if (/\/comments\//.test(location.pathname) && document.querySelector('shreddit-post[nsfw], shreddit-post[over-18], .thing.link.over18')) return true;
    const [, kind, name] = location.pathname.match(/^\/(r|u|user)\/([\w-]+)/) ?? [];
    if (!name) return false;
    const key = `/${kind === 'r' ? 'r' : 'user'}/${name}`;
    if (!asked.has(key)) asked.set(key, fetch(`${key}/about.json`).then((r) => r.json()).then(({ data }) => !!(data.over18 ?? data.subreddit?.over_18)).catch(() => false));
    if (await asked.get(key)) return true;
    const posts = [...document.querySelectorAll('shreddit-post, .thing.link')]; // if Reddit didn't answer: every post is marked
    return posts.length >= 3 && posts.every((p) => p.matches('[nsfw], [over-18], .over18'));
  }

  function leave(why) {
    if (left) return;
    left = true;
    page.setAttribute('strict-blocked', '');
    document.querySelectorAll('video, audio').forEach((m) => m.pause());
    chrome.runtime.sendMessage(why).catch(() => {});
    setTimeout(() => { left = false; }, 3000); // still here? try again
  }
  async function check() {
    if (!chrome.runtime?.id) { clearInterval(ticking); return; } // the extension was reloaded or removed
    if (left) return;
    page.toggleAttribute('strict-adult', !!state.adult);
    const now = `${location.href} ${document.title}`;
    if (now !== seen) { seen = now; reads = 0; readAt = 0; }
    // Reading the whole text is slow, so only a few times per page: feeds and slow pages fill in later.
    let text = '';
    if (state.adult && document.body && reads < 4 && Date.now() > readAt) { text = document.body.innerText.slice(0, 60000); reads++; readAt = Date.now() + 1500 * reads; }
    const why = reasonFor(state, location.href, document.title, text);
    if (why) return leave(why);
    if (state.adult && (labelled() || pictures() || (REDDIT && await reddit18()))) return leave({ adult: true });
    if (!left) page.removeAttribute('strict-blocked'); // unblocked meanwhile, or the site moved on to another page
  }
  chrome.storage.local.get(['blocked', 'adult']).then((s) => { state = s; check(); });
  chrome.storage.onChanged.addListener((c) => { for (const k of ['blocked', 'adult']) if (c[k]) state[k] = c[k].newValue; seen = ''; check(); });
  document.addEventListener('DOMContentLoaded', check);
  const ticking = setInterval(check, 700);
})();
