// Opens an extension after the dock's popup has closed: the browser shows one popup at a time.
chrome.runtime.onMessage.addListener((m, sender) => {
  if (sender.id !== chrome.runtime.id || !m.open) return;
  chrome.runtime.sendMessage(m.open, { dock: 'open', windowId: m.windowId, tabId: m.tabId })
    .then((r) => { if (r?.error) throw new Error(r.error); })
    .catch(async (e) => {
      console.warn(m.name, e.message);
      await chrome.storage.session.set({ notice: `${m.name} didn't open: ${e.message}` });
      chrome.action.openPopup({ windowId: m.windowId }).catch(() => {});
    });
});
