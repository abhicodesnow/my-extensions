// Only a new, still empty tab is ever closed, so a page you were using is never lost. Which tabs are new is kept in
// storage.session (memory only), because this worker is stopped when idle.
const EMPTY = /^$|^about:blank$|^(chrome|brave):\/\/(newtab|new-tab-page)\/?$/;
const keyOf = (tabId) => `new${tabId}`;

async function remember(tab) {
  // A restored, reopened or duplicated tab already has its address here, so those are left alone.
  if (EMPTY.test(tab.url)) await chrome.storage.session.set({ [keyOf(tab.id)]: true });
}

async function check({ tabId, url, transitionType }) {
  if (EMPTY.test(url)) return;
  const key = keyOf(tabId);
  const isNew = (await chrome.storage.session.get(key))[key];
  await chrome.storage.session.remove(key);
  // A form's answer can look like the open page but hold something new.
  if (!isNew || !/^(https?|file):/.test(url) || transitionType === 'form_submit') return;
  if ((await chrome.storage.local.get('off')).off) return;
  const tab = await chrome.tabs.get(tabId);
  const tabs = await chrome.tabs.query({ windowType: 'normal' });
  const open = tabs.find(t => t.id !== tabId && t.url === url && t.incognito === tab.incognito);
  if (!open || (await chrome.windows.get(tab.windowId)).type !== 'normal') return; // sign-in popups stay
  await chrome.tabs.update(open.id, { active: true });
  if (open.windowId !== tab.windowId) await chrome.windows.update(open.windowId, { focused: true });
  await chrome.tabs.remove(tabId);
}

// One at a time, or two new tabs with the same page would each close because of the other.
let last = Promise.resolve();
const inTurn = (fn) => (arg) => { last = last.then(() => fn(arg)).catch(() => {}); }; // the tab may already be gone
chrome.tabs.onCreated.addListener(inTurn(remember));
chrome.webNavigation.onCommitted.addListener((d) => { if (d.frameId === 0) inTurn(check)(d); });
chrome.tabs.onRemoved.addListener(inTurn((id) => chrome.storage.session.remove(keyOf(id))));

async function showState() {
  const { off } = await chrome.storage.local.get('off');
  await chrome.action.setBadgeText({ text: off ? 'off' : '' });
  await chrome.action.setTitle({ title: `Duplicate Tab Blocker: ${off ? 'off' : 'on'}` });
}
async function toggle() {
  const { off } = await chrome.storage.local.get('off');
  await chrome.storage.local.set({ off: !off });
  await showState();
}
chrome.action.onClicked.addListener(toggle);
showState();

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  (async () => {
    if (m.dock === 'open') await toggle();
    reply({ how: 'toggle', off: !!(await chrome.storage.local.get('off')).off });
  })();
  return true;
});
