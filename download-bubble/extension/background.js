// When a download finishes, show its card in the corner of the page you're on (or under the toolbar icon on pages where that isn't possible).
chrome.downloads.onChanged.addListener(async ({ id, state }) => {
  if (state?.current !== 'complete') return;
  const [item] = await chrome.downloads.search({ id });
  if (!item?.exists || !item.filename) return;
  // A one-time pass, so only cards this extension opens can show a download (not a website embedding the card).
  const token = crypto.randomUUID();
  await chrome.storage.session.set({ [token]: id });
  const page = `bubble.html?id=${id}&token=${token}`;
  await chrome.action.setPopup({ popup: `${page}&popup=1` }); // the icon re-opens the last download
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  try {
    await chrome.tabs.sendMessage(tab.id, { bubble: `${chrome.runtime.getURL(page)}&tab=${tab.id}` }, { frameId: 0 });
  } catch { // the new tab page, browser pages, or a tab opened before the extension was installed
    chrome.action.openPopup().catch(() => {});
  }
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
  chrome.action.getPopup({}).then((p) => { if (!p) throw new Error('Nothing downloaded since the browser started'); return open(); }).then(() => reply({}), (e) => reply({ error: e.message }));
  return true;
});
