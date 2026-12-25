importScripts('shared.js');
const local = chrome.storage.local;

// Where a blocked page sends you: your website, or the extension's own page if there's none (or if it's blocked itself, which would go round in circles).
function instead(state, why) {
  if (state.redirect && !reasonFor(state, state.redirect)) return state.redirect;
  return chrome.runtime.getURL(`blocked.html?${new URLSearchParams(why.adult ? { adult: 1 } : { entry: why.entry })}`);
}
async function look({ tabId, frameId, url }) {
  if (frameId !== 0) return;
  const state = await local.get(['blocked', 'adult', 'redirect']), why = reasonFor(state, url);
  if (why) chrome.tabs.update(tabId, { url: instead(state, why) }).catch(() => {}); // the tab may be gone already
}
chrome.webNavigation.onBeforeNavigate.addListener(look); // before the page loads
chrome.webNavigation.onCommitted.addListener(look); // after a site's own redirect to somewhere else
chrome.webNavigation.onHistoryStateUpdated.addListener(look); // sites that change pages without loading

// page.js found something in the page itself.
chrome.runtime.onMessage.addListener((why, sender) => {
  if (sender.id !== chrome.runtime.id || !sender.tab || !(why.adult || why.entry)) return;
  local.get(['blocked', 'adult', 'redirect']).then((state) => chrome.tabs.update(sender.tab.id, { url: instead(state, why) })).catch(() => {});
});

// With adult protection on, the browser itself forces strict SafeSearch and drops anything other pages load from adult sites.
const strict = (id, regexFilter, key, value) => ({ id, condition: { regexFilter, resourceTypes: ['main_frame', 'sub_frame'] }, action: { type: 'redirect', redirect: { transform: { queryTransform: { addOrReplaceParams: [{ key, value }] } } } } });
const RULES = [
  strict(1, '^https?://([a-z]+\\.)?google\\.[a-z.]+/(search|imghp|videohp)', 'safe', 'active'),
  strict(2, '^https?://([a-z]+\\.)?bing\\.com/(search|images|videos)', 'adlt', 'strict'),
  strict(3, '^https?://([a-z]+\\.)?duckduckgo\\.com/.*[?&]q=', 'kp', '1'),
  strict(4, '^https?://search\\.brave\\.com/(search|images|videos|news)', 'safesearch', 'strict'),
  strict(5, '^https?://([a-z.]+\\.)?search\\.yahoo\\.com/', 'vm', 'r'),
  { id: 6, condition: { requestDomains: ADULT_SITES }, action: { type: 'block' } }, // everything but the page itself, which goes to your website instead
];
// Banned sites are also handed to the browser, which redirects them before anything is sent. `look` above covers words, paths and pages that change without loading.
async function writeRules() {
  const state = await local.get(['blocked', 'adult', 'redirect']), { blocked = [], adult } = state;
  const away = (id, condition, why) => ({ id, priority: 2, condition: { ...condition, resourceTypes: ['main_frame'] }, action: { type: 'redirect', redirect: { url: instead(state, why) } } });
  const sites = blocked.filter((e) => isSite(e) && !e.includes('/')).flatMap((entry, i) => { const host = asciiHost(entry); return host ? [away(100 + i, { requestDomains: [host] }, { entry })] : []; });
  const adultSites = [away(10, { requestDomains: ADULT_SITES }, { adult: true }), away(11, { regexFilter: '^https?://[^/]*(porn|xvideo|xnxx|xhamster|hentai|rule34|onlyfans|chaturbate|camgirl)' }, { adult: true })];
  const old = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: old.map((r) => r.id), addRules: [...sites, ...(adult ? [...RULES, ...adultSites] : [])] });
}
function asciiHost(entry) { try { return new URL(`https://${entry}`).hostname; } catch { return ''; } }
let last = Promise.resolve(); // one at a time, so quick changes can't mix
const setRules = () => (last = last.then(writeRules, writeRules));
chrome.storage.onChanged.addListener((c) => { if (c.adult || c.blocked || c.redirect) setRules(); });

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  setRules();
  if (reason === 'install') chrome.runtime.openOptionsPage();
  if (reason !== 'install' && reason !== 'update') return;
  // Tabs that are already open don't get the scripts by themselves. The browser's own pages refuse them, which is fine.
  const [{ matches, js, css }] = chrome.runtime.getManifest().content_scripts;
  for (const tab of await chrome.tabs.query({ url: matches })) {
    const target = { tabId: tab.id };
    chrome.scripting.insertCSS({ target, files: css }).catch(() => {});
    chrome.scripting.executeScript({ target, files: js }).catch(() => {});
  }
});

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  if (m.dock === 'how') return void reply({ how: 'open' });
  chrome.runtime.openOptionsPage().then(() => reply({}), (e) => reply({ error: e.message }));
  return true;
});
