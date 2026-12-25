chrome.action.onClicked.addListener(async (tab) => {
  let title = '', text = '';
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['picker.js'] });
  } catch {
    title = "Pop Out can't be used on the browser's own pages";
    text = '✕';
  }
  await chrome.action.setBadgeText({ tabId: tab.id, text });
  await chrome.action.setTitle({ tabId: tab.id, title });
});

async function stream() {
  // Only the tab where you last picked something. The floating window can't choose another one.
  const { picked } = await chrome.storage.session.get('picked');
  for (let tries = 0; ; tries++) {
    try { return { id: await chrome.tabCapture.getMediaStreamId({ targetTabId: picked }) }; } catch (e) {
      if (tries > 9) return { error: e.message };
      await new Promise(r => setTimeout(r, 200)); // the previous window may still be letting go of the tab
    }
  }
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (m === 'picked') chrome.storage.session.set({ picked: sender.tab.id }).then(reply);
  else if (m === 'stream') stream().then(reply);
  else return;
  return true;
});

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  // It only gets to see the page after a real click or its shortcut, so the dock shows the shortcut.
  chrome.commands.getAll().then((all) => reply({ how: 'key', key: all.find((c) => c.name === '_execute_action')?.shortcut }));
  return true;
});
