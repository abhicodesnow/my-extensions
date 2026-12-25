// Freezes what the tab shows, then puts the selection box (overlay.js) on top of it.
let creating = null;
async function startReader() { // reader.html loads the OCR engine while you are still dragging
  if (await chrome.offscreen.hasDocument()) return;
  await (creating ??= chrome.offscreen.createDocument({
    url: 'reader.html', reasons: ['WORKERS', 'CLIPBOARD'], justification: 'Read text from the chosen area and copy it',
  }).finally(() => { creating = null; }));
}

chrome.action.onClicked.addListener(async (tab) => {
  try {
    const target = { tabId: tab.id };
    // A message still showing from the last snip would end up in the new picture.
    await chrome.scripting.executeScript({ target, func: () => globalThis.snipTextClose
      && new Promise((gone) => { globalThis.snipTextClose(); requestAnimationFrame(() => requestAnimationFrame(() => gone())); }) });
    const [shot] = await Promise.all([chrome.tabs.captureVisibleTab(tab.windowId, { format: 'png' }), startReader()]);
    await chrome.scripting.executeScript({ target, files: ['overlay.js'] });
    await chrome.scripting.executeScript({ target, func: (s) => globalThis.snipText(s), args: [shot] });
    chrome.action.setBadgeText({ tabId: tab.id, text: '' });
  } catch (e) { // browser pages and the extension store don't allow extensions
    console.warn(e);
    chrome.action.setBadgeText({ tabId: tab.id, text: '✕' });
    chrome.action.setTitle({ tabId: tab.id, title: 'Can\'t read this page. For a PDF on your computer, turn on "Allow access to file URLs" for Snip Text.' });
  }
});

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  // It only gets to see the page after a real click or its shortcut, so the dock shows the shortcut.
  chrome.commands.getAll().then((all) => reply({ how: 'key', key: all.find((c) => c.name === '_execute_action')?.shortcut }));
  return true;
});
