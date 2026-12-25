// What counts as blocked. Used by the background, the pages and the settings page. `var`, because it can be loaded twice into one page.

// Adult sites whose names don't give them away to ADULT_NAME below. Subdomains are included.
var ADULT_SITES = ['adultfriendfinder.com', 'ashemaletube.com', 'beeg.com', 'bongacams.com', 'brazzers.com', 'cam4.com', 'camsoda.com', 'chaturbate.com', 'coomer.st', 'coomer.su', 'drtuber.com', 'eporner.com', 'erome.com', 'f95zone.to',
  'fansly.com', 'fapello.com', 'gelbooru.com', 'hanime.tv', 'hclips.com', 'heavy-r.com', 'hqporner.com', 'imagefap.com', 'ixxx.com', 'javhd.com', 'jerkmate.com', 'kemono.su', 'kemono.cr', 'literotica.com', 'livejasmin.com', 'manyvids.com', 'missav.com', 'missav.ws',
  'motherless.com', 'myfreecams.com', 'nhentai.net', 'onlyfans.com', 'pornhub.com', 'redgifs.com', 'redtube.com', 'rule34.xxx', 'simpcity.su', 'spankbang.com', 'stripchat.com', 'sxyprn.com', 'thothub.to', 'tnaflix.com', 'tube8.com', 'txxx.com', 'xhamster.com', 'xnxx.com', 'xvideos.com', 'youjizz.com', 'youporn.com'];
var ADULT_NAME = /porn|xvideo|xnxx|xhamster|hentai|xxx|rule34|onlyfans|chaturbate|camgirl|milf(?!ord)|(^|[.\d-])sex(y|cam|chat|tube|vid|toy|stor)|\.(xxx|porn|adult|sexy?)$/;
// One of these in an address or title is enough. In the text of a page it takes several, so a news story that mentions the word still opens.
var ADULT_STRONG = /^(porn\w*|xxx+|xvideos?|xnxx|xhamster|redtube|youporn|brazzers|onlyfans|chaturbate|hentai|rule ?34|milfs?|blowjobs?|handjobs?|creampies?|gangbangs?|cumshots?|deepthroat|camgirls?|gonewild\w*|threesomes?|chudai|nudes|bdsm|boob(s|ies)?|boobz|titties|topless|busty|horny|sex(y|iest)? (boobs?|ass)|sex (videos?|tapes?|cams?|chat|clips?|stories|scenes?)|sexy (videos?|girls?|pics?|photos?))$/;
var ADULT_WEAK = /^(sex|sexy|nude|naked|nsfw|erotic\w*|tits|anal|orgasms?|masturbat\w*|fetish\w*|escorts?|strippers?|cum|dick|cock|pussy|fuck\w*|uncensored|onlyfan)$/;

// Words that are explicit or innocent depending on the company they keep: "nude" and "nude woman" against "nude lipstick", "breasts" against "breast cancer".
var ADULT_MAYBE = /^(sex|sexy|sexual|nude|nudity|naked|undress(ed|ing)|breasts?|tits|nipples?|cleavage|buttocks|butts?|ass|asses|anal|erotica?|sensual|nsfw|orgasms?|masturbat\w*|fetish|strippers?|striptease|dicks?|cocks?|penis|vagina|pussy|fuck\w*|cum|seductive)$/;
var PERSON = /^(girls?|wom[ae]n|females?|lad(y|ies)|m[ae]n|males?|guys?|couples?|models?|wife|wives|bhabhi|aunt(y|ies)|actress(es)?|teens?|blondes?|brunettes?|persons?|people|bod(y|ies))$/;
var FILLER = /^(the|an?|of|with|and|in|on|for|her|his|hot|big|huge|small|bare|real|full|young|beautiful|cute|best|top|new|free|hd|4k|\d+|pics?|pictures?|photos?|photography|images?|wallpapers?|videos?|clips?|gifs?|movies?|scenes?|art|desi|indian|asian|celebrit(y|ies)|beach|bed|bedroom|shower|skin)$/;
var INNOCENT = /\b(cancer|exam\w*|(breast)?feeding|surgery|surgical|medical|doctor|health|anatomy|mole|lipstick|heels|paintings?|sculptures?|statues?|museum|education)\b/;

function plain(text) { return text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim(); }
function isSite(entry) { return entry.includes('.') && !entry.includes(' '); }

// What you typed, as it's stored: "https://www.Reddit.com/r/memes/" becomes "reddit.com/r/memes". Empty if it would block nearly everything.
function cleanEntry(text) {
  const e = text.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '').replace(/\s+/g, ' ');
  return (isSite(e) ? /^[^/]+\.[^./]{2,}(\/|$)/.test(e) : plain(e).length >= 3) ? e : '';
}
// The website to go to instead. Empty if it isn't one.
function cleanRedirect(text) {
  const t = text.trim();
  try { const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); return u.hostname.includes('.') && !/\s/.test(t) ? u.href : ''; } catch { return ''; }
}

// The address in three parts, or null for pages that aren't websites.
function parts(href) {
  const u = new URL(href);
  if (!/^https?:$/.test(u.protocol)) return null;
  let path = u.pathname + u.search;
  try { path = decodeURIComponent(path); } catch { /* not valid text: match it as it is */ }
  return { host: u.hostname.replace(/^www\./, ''), path, words: plain(path), searches: searches(u) };
}
// What was searched for: "?q=…" and its relatives, or the last part of addresses like /s/photos/…, /search/… and /tags/….
function searches(u) {
  const found = [...u.searchParams].filter(([k]) => /^(q|query|s|k|p|text|term|wd|phrase|keywords?|search\w*|_nkw)$/i.test(k)).map(([, v]) => v);
  const path = u.pathname.split('/').filter(Boolean);
  if (path.length > 1 && path.slice(0, -1).some((x) => /^(s|search|tags?|tagged|topics?|explore|hashtag|r|photos?|images?|videos?|pictures|stock-photos|free-photos)$/i.test(x))) {
    try { found.push(decodeURIComponent(path.at(-1))); } catch { /* not valid text */ }
  }
  return found.map(plain).filter(Boolean);
}
// "naked", "hot sexy girls photos": nothing but explicit words and the usual company. Any other word ("mole rat", "education", "lipstick") makes it a real search.
function explicitSearch(q) { const w = q.split(' '); return w.some((x) => ADULT_MAYBE.test(x)) && w.every((x) => ADULT_MAYBE.test(x) || PERSON.test(x) || FILLER.test(x)); }
// A picture's description: "topless woman on a bed", "a naked man standing". Not "nude statue in a museum" or "woman having a breast exam".
function explicitPicture(caption) {
  const text = plain(caption), w = text.split(' ');
  if (INNOCENT.test(text)) return false;
  return adultWords(text).strong > 0 || (w.some((x) => PERSON.test(x)) && w.some((x) => ADULT_MAYBE.test(x) && !/^(sex|sexual|breast|ass)$/.test(x))) || explicitSearch(text);
}
var on = (host, site) => host === site || host.endsWith(`.${site}`);

// Which adult words are in here? Looks at single words and pairs ("sex video"). `strong` and `weak` count different words, `often` is how many in a thousand are strong.
function adultWords(text) {
  const w = plain(text).split(' '), strong = new Set(), weak = new Set();
  let hits = 0;
  w.forEach((a, i) => {
    for (const t of [a, `${a} ${w[i + 1] ?? ''}`]) {
      if (ADULT_STRONG.test(t)) { hits++; strong.add(t.slice(0, 4)); } // porn, pornography and pornographic are one word, not three
      else if (ADULT_WEAK.test(t)) weak.add(t);
    }
  });
  return { strong: strong.size, weak: weak.size, often: (1000 * hits) / w.length };
}
function isAdult(p, title = '', text = '') {
  if (ADULT_NAME.test(p.host) || ADULT_SITES.some((s) => on(p.host, s))) return true;
  const top = adultWords(`${p.path} | ${title}`);
  if (top.strong || top.weak >= 2 || p.searches?.some(explicitSearch)) return true;
  if (!text) return false;
  const body = adultWords(text);
  return body.often >= 8 && (body.strong >= 2 || body.weak >= 4); // long articles that touch on the subject stay under 3
}

// Why this page is blocked: { entry } from your list, { adult: true }, or null. A site covers its subdomains. A word counts anywhere in the
// site's name ("cric" in espncricinfo.com), but only at the start of a word in the rest of the address and the title ("art" shouldn't block "start").
function reasonFor({ blocked = [], adult = false }, href, title = '', text = '') {
  const p = parts(href);
  if (!p) return null;
  const words = ` ${p.words} ${plain(title)}`;
  const entry = blocked.find((e) => {
    if (isSite(e)) { const [site, ...rest] = e.split('/'); return on(p.host, site) && p.path.toLowerCase().startsWith(`/${rest.join('/')}`); }
    return p.host.includes(plain(e).replaceAll(' ', '')) || words.includes(` ${plain(e)}`);
  });
  if (entry) return { entry };
  return adult && isAdult(p, title, text) ? { adult: true } : null;
}
