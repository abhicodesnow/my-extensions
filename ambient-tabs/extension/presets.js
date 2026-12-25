// Shared by the background, popup and settings pages.
export const STEMS = {
  rain: 'Rain on window', thunder: 'Distant thunder', brown: 'Brown noise', wind: 'Soft wind', ocean: 'Ocean waves',
  fire: 'Crackling fire', chimes: 'Wind chimes', tick: 'Clock tick', cafe: 'Coffee shop', library: 'Library', music: 'Music',
};
// Stems that play your own files from these folders (the rest are made in code).
export const FOLDERS = { cafe: 'sounds/cafe', library: 'sounds/library' };
export const PLAYLISTS = ['coding', 'reading', 'writing', 'creative', 'admin', 'idle'];

const PRESETS = {
  coding: { name: 'Coding & debugging', playlist: 'coding', mix: { rain: 55, brown: 25, music: 40 } },
  reading: { name: 'Deep reading', playlist: 'reading', mix: { library: 50, fire: 30, music: 35 } },
  writing: { name: 'Writing & notes', playlist: 'writing', mix: { music: 60, fire: 15 } },
  creative: { name: 'Creative & design', playlist: 'creative', mix: { music: 60, wind: 10 } },
  admin: { name: 'Email & admin', playlist: 'admin', mix: { cafe: 50, music: 35 } },
  shopping: { name: 'Shopping', playlist: 'admin', mix: { music: 30, chimes: 35 } },
  distraction: { name: 'Doomscrolling', playlist: 'idle', mix: { tick: 25 } },
  media: { name: 'Video & music (silent)', playlist: 'idle', mix: {} },
  idle: { name: 'New tab', playlist: 'idle', mix: { wind: 35, ocean: 40, music: 25 } },
  other: { name: 'Everything else', playlist: 'idle', mix: { rain: 30 } },
};
const RULES = [
  ['youtube.com/shorts', 'distraction'],
  ...['youtube.com', 'netflix.com', 'spotify.com', 'twitch.tv', 'primevideo.com', 'hotstar.com'].map((d) => [d, 'media']),
  ...['x.com', 'twitter.com', 'instagram.com', 'reddit.com', 'facebook.com', 'tiktok.com'].map((d) => [d, 'distraction']),
  ...['github.com', 'gitlab.com', 'stackoverflow.com', 'stackexchange.com', 'developer.mozilla.org', 'codeforces.com', 'leetcode.com', 'localhost', '127.0.0.1'].map((d) => [d, 'coding']),
  ...['docs.google.com', 'notion.so', 'overleaf.com', 'obsidian.md'].map((d) => [d, 'writing']),
  ...['wikipedia.org', 'arxiv.org', 'substack.com', 'medium.com', '/\\.pdf([?#]|$)/'].map((d) => [d, 'reading']),
  ...['figma.com', 'canva.com', 'pinterest.*', 'dribbble.com', 'behance.net'].map((d) => [d, 'creative']),
  ...['mail.google.com', 'calendar.google.com', 'slack.com', 'linkedin.com', 'outlook.live.com', 'outlook.office.com'].map((d) => [d, 'admin']),
  ...['amazon.*', 'flipkart.com', 'myntra.com'].map((d) => [d, 'shopping']),
];
export const DEFAULTS = { presets: PRESETS, rules: RULES, volume: 60, muted: false, night: true };
export const settings = async () => structuredClone({ ...DEFAULTS, ...(await chrome.storage.local.get()) }); // a copy, so edits never touch DEFAULTS

// "github.com" also covers its subdomains, "*" is a wildcard, a "/" adds a path that must start the same way,
// a ":" means the port counts, and /…/ is a regular expression tested on the whole address.
export function matches(pattern, url) {
  if (pattern.length > 2 && pattern.startsWith('/') && pattern.endsWith('/')) {
    try { return new RegExp(pattern.slice(1, -1), 'i').test(url.href); } catch { return false; }
  }
  const glob = pattern.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*');
  const host = (pattern.includes(':') ? url.host : url.hostname).replace(/^www\./, '');
  return pattern.includes('/') ? new RegExp(`^(.*\\.)?${glob}`, 'i').test(host + url.pathname) : new RegExp(`^(.*\\.)?${glob}$`, 'i').test(host);
}

export function presetFor(address, rules, presets) {
  if (!address || /^(about:blank|(chrome|brave|edge):\/\/(newtab|new-tab-page)|chrome-search:)/.test(address)) return 'idle';
  let url;
  try { url = new URL(address); } catch { return 'other'; }
  const rule = rules.find(([pattern, id]) => presets[id] && matches(pattern, url));
  return rule ? rule[1] : 'other';
}
