// Used by the pages and the popup.
function clock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), two = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}

// What you typed, as it's stored: "https://www.Reddit.com/r/memes/" becomes "reddit.com/r/memes". Empty if it would block nearly everything.
function cleanEntry(text) {
  const e = text.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '').replace(/\s+/g, ' ');
  return (isSite(e) ? /^[^/]+\.[^./]{2,}(\/|$)/.test(e) : e.replace(/[^\p{L}\p{N}]/gu, '').length >= 3) ? e : '';
}
function isSite(entry) { return entry.includes('.') && !entry.includes(' '); }

// The entry that blocks this page, if any. A site covers its subdomains. A word counts anywhere in the site's name
// ("cric" in espncricinfo.com), but only at the start of a word in the rest of the address and the title ("art" shouldn't block "start").
function blockedBy(entries, href, title) {
  const u = new URL(href);
  if (!/^https?:$/.test(u.protocol)) return;
  const host = u.hostname.replace(/^www\./, '');
  let path = u.pathname + u.search;
  try { path = decodeURIComponent(path); } catch { /* not valid text: match it as it is */ }
  const words = ` ${path} ${title}`.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ');
  return entries.find((e) => {
    if (isSite(e)) { const [site, ...rest] = e.split('/'); return (host === site || host.endsWith(`.${site}`)) && path.toLowerCase().startsWith(`/${rest.join('/')}`); }
    const word = e.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
    return host.includes(word.replaceAll(' ', '')) || words.includes(` ${word}`);
  });
}
