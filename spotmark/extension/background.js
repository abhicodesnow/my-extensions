importScripts('shared.js');

const WEB = ['http://*/*', 'https://*/*'];
const inject = (tabId) =>
  chrome.scripting.executeScript({ target: { tabId }, files: ['shared.js', 'content.js'] });

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({
    id: 'save', title: 'Bookmark this spot',
    contexts: ['page', 'selection', 'link', 'image'], documentUrlPatterns: WEB,
  });
  // Tabs that were already open have no content script yet.
  for (const tab of await chrome.tabs.query({ url: WEB })) inject(tab.id).catch(() => {});
});

async function save(tab, from) {
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'save', from }, { frameId: 0 });
  } catch {
    // Browser pages and the extension store do not allow extensions to run.
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    await chrome.action.setTitle({ tabId: tab.id, title: 'Spotmark cannot run on this page. If it is a normal website, reload it.' });
  }
}
chrome.contextMenus.onClicked.addListener((info, tab) => save(tab, info.frameId ? 'frame' : 'menu'));
chrome.commands.onCommand.addListener((command, tab) => { if (command === 'save') save(tab, 'key'); });

async function open(id) {
  const bm = (await chrome.storage.local.get(id))[id];
  if (!bm) return;
  const matches = (await chrome.tabs.query({ url: WEB })).filter((t) => pageKey(t.url) === bm.page);
  let tab = matches.find((t) => t.active) ?? matches[0];
  const existing = Boolean(tab);
  tab ??= await chrome.tabs.create({ url: bm.url });
  // A page that is still loading collects this as soon as its content script starts.
  const pending = `jump:${tab.id}`;
  await chrome.storage.session.set({ [pending]: id });
  if (!existing) return;
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'jump', bm }, { frameId: 0 });
    await chrome.storage.session.remove(pending);
  } catch {
    await inject(tab.id);
  }
}

async function collect(tabId, page) {
  const pending = `jump:${tabId}`;
  const id = (await chrome.storage.session.get(pending))[pending];
  const bm = id && (await chrome.storage.local.get(id))[id];
  if (!bm || bm.page !== page) return null; // for example, a login page came first
  await chrome.storage.session.remove(pending);
  return bm;
}

let opening = Promise.resolve();
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.type === 'open') {
    opening = open(msg.id).catch((e) => console.error('Spotmark could not open the bookmark', e));
    opening.then(() => reply());
  } else if (msg.type === 'ready') {
    opening.then(() => collect(sender.tab.id, msg.page)).then(reply, () => reply(null));
  }
  return true;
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
