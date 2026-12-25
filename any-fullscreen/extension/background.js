// Fullscreens the whole window, so it works on every site. Remembers how the window was, to put it back.
async function toggle(tab) {
  const win = await chrome.windows.get(tab.windowId);
  const key = `was${win.id}`;
  if (win.state === 'fullscreen') {
    const was = (await chrome.storage.session.get(key))[key];
    await chrome.windows.update(win.id, { state: was ?? 'normal' });
    return chrome.storage.session.remove(key);
  }
  await chrome.storage.session.set({ [key]: win.state === 'minimized' ? 'normal' : win.state });
  await chrome.windows.update(win.id, { state: 'fullscreen' });
  // Esc can't be caught by the browser here, so the page listens for it. Not possible on the browser's own pages.
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ['esc.js'] }).catch(() => {});
}

async function exit(windowId) {
  if ((await chrome.windows.get(windowId)).state === 'fullscreen') await toggle({ windowId });
}

chrome.commands.onCommand.addListener((command, tab) => { if (command === 'toggle') toggle(tab); });
chrome.action.onClicked.addListener(toggle);
chrome.runtime.onMessage.addListener((m, sender) => { if (m === 'esc' && sender.tab) exit(sender.tab.windowId); });

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  // It only gets to see the page after a real click or its shortcut, so the dock shows the shortcut.
  chrome.commands.getAll().then((all) => reply({ how: 'key', key: all.find((c) => c.name === 'toggle')?.shortcut }));
  return true;
});
