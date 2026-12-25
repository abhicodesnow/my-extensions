// Finds a name (a CSS selector) for a part of the page that will still fit it on your next visit.
globalThis.pageRemixSelect ??= (() => {
  const count = (s) => { try { return document.querySelectorAll(s).length; } catch { return 0; } };
  // Names made up by a build tool ("css-1x2y3z", "_3xK9a") or that come and go ("active") are no use.
  const lasting = (w) => {
    if (w.length < 2 || w.length > 40 || /[:/[\]]/.test(w)) return false;
    if (/^(css|sc|jsx|jss|svelte|emotion|chakra|ng|ember|react|radix|headlessui)-|^_|__\w*\d/i.test(w) || /\d{3}|[a-z]\d+[a-z]/i.test(w)) return false; // made by a tool
    if (/^(is|has)-|^(active|selected|hover|focus(ed)?|open(ed)?|closed?|show(n)?|hidden|visible|loaded|loading|current|disabled|expanded|collapsed)$/i.test(w)) return false; // a passing state
    const vowels = (w.match(/[aeiou]/gi) ?? []).length; // short jumbles, like Google's "MjjYud" and "yuRUbf"
    return !(w.length <= 8 && ((/[A-Z]/.test(w.slice(1)) && vowels / w.length < .25) || /[a-z][A-Z]{2,}[a-z]/.test(w)));
  };
  const own = (e) => { // from best to worst
    const tag = e.localName.replace(/[^\w-]/g, (c) => `\\${c}`), out = [], q = (a) => `[${a}=${CSS.escape(e.getAttribute(a)).length < 80 ? JSON.stringify(e.getAttribute(a)) : '""'}]`;
    if (e.id && lasting(e.id)) out.push(`#${CSS.escape(e.id)}`);
    for (const a of ['data-testid', 'data-test-id', 'data-test', 'data-qa', 'data-component', 'data-target', 'name', 'role', 'aria-label', 'itemprop']) if (e.getAttribute(a) && !/\d{2}/.test(e.getAttribute(a))) out.push(tag + q(a));
    if (tag.includes('-')) out.push(tag);
    const classes = [...e.classList].filter(lasting).slice(0, 4).map((c) => `.${CSS.escape(c)}`);
    for (const c of e.classList) { const m = c.match(/^([a-z][\w-]*__)(?=\w*[\dA-Z])\w{4,10}$/i); if (m) out.push(`${tag}[class*="${m[1]}"]`); } // "card__x7Kp2": the first half stays the same
    if (classes.length) { out.push(tag + classes.join('')); for (const c of classes) out.push(tag + c); }
    if (/^(main|nav|header|footer|aside|h1|form|video)$/.test(tag)) out.push(tag);
    return out;
  };
  function one(e) { // { sel, fragile }: fragile means it's only known by its position
    const mine = own(e); for (const s of mine) if (count(s) === 1) return { sel: s, fragile: false };
    const above = []; for (let p = e.parentElement; p && p !== document.body && above.length < 8; p = p.parentElement) { const s = own(p).find((x) => count(x) === 1); if (s) above.push([s, p]); }
    for (const [a] of above) for (const s of mine) if (count(`${a} ${s}`) === 1) return { sel: `${a} ${s}`, fragile: false };
    const p = e.parentElement; if (!p || e === document.body) return { sel: 'body', fragile: false };
    const same = [...p.children].filter((x) => x.localName === e.localName), tag = own(e).find((s) => /^[\w-]+$/.test(s)) ?? e.localName, spot = same.length > 1 ? `${tag}:nth-of-type(${same.indexOf(e) + 1})` : tag, up = p === document.body ? { sel: 'body', fragile: false } : one(p);
    return { sel: `${up.sel} > ${spot}`, fragile: up.fragile || same.length > 1 || !mine.length };
  }
  // Every part of the same kind, like all the promoted cards in a list.
  function alike(e) { const s = own(e).find((x) => !x.startsWith('#') && count(x) > 1 && count(x) <= 500); return s ? { sel: s, count: count(s) } : null; }
  return { one, alike, lasting };
})();
