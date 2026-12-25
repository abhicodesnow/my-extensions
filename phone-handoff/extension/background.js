chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: 'qr', title: 'Send to phone (QR code)', contexts: ['link', 'selection'] });
});
chrome.contextMenus.onClicked.addListener(async ({ linkUrl, selectionText }, tab) => {
  await chrome.storage.session.set({ clicked: { link: linkUrl, text: selectionText, at: Date.now() } });
  await chrome.action.openPopup({ windowId: tab.windowId });
});

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  // It only gets to see the page after a real click or its shortcut, so the dock shows the shortcut.
  chrome.commands.getAll().then((all) => reply({ how: 'key', key: all.find((c) => c.name === '_execute_action')?.shortcut }));
  return true;
});
