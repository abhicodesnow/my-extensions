// Opens the editor on a page, and shows how many changes a page has.
async function edit(tabId) {
  let title = '', text = '';
  // apply.js is already there, except in tabs that were open before the extension was added
  try { await chrome.scripting.executeScript({ target: { tabId }, files: ['apply.js', 'select.js', 'edit.js'] }); } catch { title = 'Page Remix can’t change the browser’s own pages'; text = '✕'; }
  if (text) { await chrome.action.setBadgeText({ tabId, text }); await chrome.action.setTitle({ tabId, title }); }
}
chrome.action.onClicked.addListener((tab) => edit(tab.id));
chrome.runtime.onMessage.addListener((m, sender) => { if (sender.tab && Number.isInteger(m.count)) { chrome.action.setBadgeBackgroundColor({ color: '#0d9488' }); chrome.action.setBadgeText({ tabId: sender.tab.id, text: m.count ? String(m.count) : '' }); } });

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  if (m.dock === 'how') return void reply({ how: 'open' });
  edit(m.tabId).then(() => reply({}));
  return true;
});
