// Tabs that are already open get the trail right away, without a reload.
chrome.runtime.onInstalled.addListener(async () => {
  for (const tab of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] }))
    chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['trail.js'] }).catch(() => {});
});

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  if (m.dock === 'how') return void reply({ how: 'open' });
  const open = async () => {
    for (let i = 0; ; i++) { // the dock's own popup needs a moment to close
      try { return await chrome.action.openPopup({ windowId: m.windowId }); } catch (e) { if (i > 30) throw e; }
      await chrome.windows.update(m.windowId, { focused: true });
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  open().then(() => reply({}), (e) => reply({ error: e.message }));
  return true;
});
