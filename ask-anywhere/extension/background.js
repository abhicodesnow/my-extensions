// Page scripts must not be able to read the keys, not even our own key.js.
chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

// The real websites don't allow being shown inside another page, so they get a small window of their own, with your usual sign-ins.
const SITES = { claude: 'https://claude.ai/new', chatgpt: 'https://chatgpt.com/', geminiweb: 'https://gemini.google.com/app', deepseek: 'https://chat.deepseek.com/' };
const at = async () => { const { site } = await chrome.storage.session.get('site'); return site && await chrome.windows.get(site.win).then(() => site, () => null); };
async function openSite(name, text) {
  const url = SITES[name]; if (!url) return;
  let site = await at();
  await chrome.storage.session.set({ waiting: text ? { host: new URL(url).host, text, until: Date.now() + 10 * 60e3 } : null }); // before the page loads; 10 minutes, in case you have to sign in first
  if (site) { await chrome.tabs.update(site.tab, { url }); await chrome.windows.update(site.win, { focused: true }); }
  else { const w = await chrome.windows.create({ url, type: 'popup', width: 720, height: 680 }); site = { win: w.id, tab: w.tabs[0].id }; }
  await chrome.storage.session.set({ site });
  const tab = await chrome.tabs.get(site.tab); if (tab.status === 'complete') fill(tab); // it was quicker than us
}
// Types your question into the site's own box. You press Enter there yourself.
async function type(text) {
  for (let i = 0; i < 60; i++, await new Promise((r) => setTimeout(r, 250))) {
    const box = [...document.querySelectorAll('textarea, [contenteditable=true], [contenteditable=plaintext-only]')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().width > 150).pop();
    if (!box) continue;
    box.focus(); document.execCommand('insertText', false, text);
    await new Promise((r) => setTimeout(r, 800)); // some sites swap their box for another while loading, and the text is lost
    if (box.isConnected && (box.value ?? box.innerText).trim()) return true;
  }
}
let typing = false;
async function fill(tab) {
  const { site, waiting } = await chrome.storage.session.get(['site', 'waiting']);
  if (tab.id !== site?.tab || !waiting || Date.now() > waiting.until || !tab.url || new URL(tab.url).host !== waiting.host || typing) return;
  typing = true;
  try { const [r] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: type, args: [waiting.text] }); if (r.result) await chrome.storage.session.set({ waiting: null }); } catch {} finally { typing = false; } // it moved to another page, such as sign-in: the next load tries again
}
chrome.tabs.onUpdated.addListener((id, change, tab) => { if (change.status === 'complete') fill(tab); });

async function toggle(tabId) {
  const site = await at(); if (site?.tab === tabId) return void await chrome.windows.remove(site.win);
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['key.js'] }); // for tabs that were open before the extension was added
    await chrome.tabs.sendMessage(tabId, { ask: 'toggle' }, { frameId: 0 });
  } catch { // the browser's own pages, like a new tab, can't be drawn on: use a small window
    await chrome.windows.create({ url: `ask.html?tab=${tabId}`, type: 'popup', width: 700, height: 560 });
  }
}
// Tabs that were already open don't get key.js by themselves, so Ctrl+/ would do nothing there until a refresh.
chrome.runtime.onInstalled.addListener(async () => {
  for (const { id } of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'], discarded: false })) chrome.scripting.executeScript({ target: { tabId: id, allFrames: true }, files: ['key.js'] }).catch(() => {});
});
chrome.action.onClicked.addListener((tab) => toggle(tab.id));
chrome.runtime.onMessage.addListener((m, sender) => { if (m.ask === 'toggle' && sender.tab) toggle(sender.tab.id); if (m.site && sender.origin === location.origin) openSite(m.site, m.text); });

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  if (m.dock === 'how') return void reply({ how: 'open' });
  toggle(m.tabId).then(() => reply({}));
  return true;
});
