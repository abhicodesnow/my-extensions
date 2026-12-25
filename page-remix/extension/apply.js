// Puts your changes on every page you visit, before it's drawn. A change: { sel, path?, label, hide?, x?, y?, w?, h?, fix? }.
globalThis.pageRemix ??= (() => {
  const KEY = `site:${location.hostname.replace(/^www\./, '')}`, sheet = new CSSStyleSheet();
  let changes = [], count = 0;
  // "Pages like this one": parts of the address with a number in them (ids, dates) may be anything.
  const pathOf = () => location.pathname.split('/').map((s) => (/\d/.test(s) ? '*' : s)).join('/');
  const here = (c) => !c.path || c.path === pathOf();
  const query = (s) => { try { return document.querySelectorAll(s); } catch { return []; } };
  const css = (c) => {
    const s = []; if (c.hide) s.push('display:none');
    else {
      if (c.fix?.inline) s.push('display:inline-block');
      if (c.x || c.y) { s.push(`translate:${c.x || 0}px ${c.y || 0}px`); if (c.fix?.static) s.push('position:relative', 'z-index:1'); }
      if (c.w || c.h) s.push('box-sizing:border-box');
      if (c.w) s.push(`width:${c.w}px`, 'min-width:0', 'max-width:none'); if (c.h) s.push(`height:${c.h}px`, 'min-height:0', 'max-height:none'); else if (c.w && c.fix?.picture) s.push('height:auto');
      if (c.fix?.flex) s.push('flex:none');
    }
    return `${c.sel}:not(#_#_#_){${s.map((x) => `${x} !important`).join(';')}}`; // the :not() only makes it outrank the site's own styles
  };
  function draw() {
    const now = changes.filter(here); sheet.replaceSync(''); for (const c of now) try { sheet.insertRule(css(c), sheet.cssRules.length); } catch { /* a name this browser can't read */ }
    if (now.length && !document.adoptedStyleSheets.includes(sheet)) document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet]; // some sites replace the list
    // Only a style written on the part itself, with !important, still beats ours. So that one goes.
    // shortcut: checked when the page loads or changes address, watch for new parts if a site adds such adverts later
    for (const c of now) for (const e of query(c.sel)) for (const p of ['display', 'width', 'height', 'max-width', 'min-width', 'max-height', 'min-height', 'translate']) if (e.style?.getPropertyPriority(p)) e.style.removeProperty(p);
    if (now.length !== count) chrome.runtime.sendMessage({ count: count = now.length }).catch(() => {});
  }
  const ready = chrome.storage.local.get(KEY).then((s) => { changes = s[KEY] ?? []; draw(); });
  chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c[KEY]) { changes = c[KEY].newValue ?? []; draw(); } });
  for (const e of ['DOMContentLoaded', 'load']) addEventListener(e, draw);
  globalThis.navigation?.addEventListener('currententrychange', draw); // sites that change page without loading a new one
  return { ready, here, pathOf, sheet, get changes() { return changes; }, preview(c) { changes = c; draw(); }, save: () => (changes.length ? chrome.storage.local.set({ [KEY]: changes }) : chrome.storage.local.remove(KEY)) };
})();
