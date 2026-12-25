// Sends PDFs to the reader. The browser does the matching itself (by the page's declared type), so nothing else is touched.
const READER = chrome.runtime.getURL('viewer.html');
const RULES = [
  { id: 1, priority: 3, action: { type: 'allow' }, // files the site wants downloaded are downloaded
    condition: { urlFilter: '*', resourceTypes: ['main_frame'], responseHeaders: [{ header: 'content-disposition', values: ['attachment*'] }] } },
  { id: 2, priority: 2, action: { type: 'redirect', redirect: { regexSubstitution: `${READER}?file=\\0` } }, // POST results can't be asked for again
    condition: { regexFilter: '^https?://.*$', resourceTypes: ['main_frame'], excludedRequestMethods: ['post'], responseHeaders: [{ header: 'content-type', values: ['application/pdf', 'application/pdf;*'] }] } },
  { id: 3, priority: 2, action: { type: 'redirect', redirect: { regexSubstitution: `${READER}?file=\\0` } },
    condition: { regexFilter: '^file://.*\\.pdf$', resourceTypes: ['main_frame'] } },
];
chrome.runtime.onInstalled.addListener(async () => {
  const old = await chrome.declarativeNetRequest.getDynamicRules();
  await chrome.declarativeNetRequest.updateDynamicRules({ removeRuleIds: old.map((r) => r.id), addRules: RULES });
});
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: READER }));

// "Open in the browser's own viewer": let that one address through in that one tab.
const ruleFor = (tabId) => 1000 + (tabId % 1e6);
const forget = (tabId) => chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [ruleFor(tabId)] });
chrome.runtime.onMessage.addListener((m, sender) => {
  if (sender.id !== chrome.runtime.id || !m.native || !sender.tab) return;
  const tabId = sender.tab.id;
  chrome.storage.session.set({ [`native${tabId}`]: m.native.split('#')[0] })
    .then(() => chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [ruleFor(tabId)], addRules: [{ id: ruleFor(tabId), priority: 9, action: { type: 'allow' }, condition: { urlFilter: `|${m.native.split('#')[0]}|`, tabIds: [tabId], resourceTypes: ['main_frame'] } }] }))
    .then(() => chrome.tabs.update(tabId, { url: m.native }));
});
chrome.webNavigation.onCommitted.addListener(async ({ tabId, frameId, url }) => {
  if (frameId) return;
  const key = `native${tabId}`, { [key]: allowed } = await chrome.storage.session.get(key);
  if (allowed && url.split('#')[0] !== allowed) { await chrome.storage.session.remove(key); forget(tabId); }
});
chrome.tabs.onRemoved.addListener((tabId) => { forget(tabId); chrome.storage.session.remove(`native${tabId}`); });

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  if (m.dock === 'how') return void reply({ how: 'open' });
  chrome.tabs.create({ url: READER }).then(() => reply({}), (e) => reply({ error: e.message }));
  return true;
});
