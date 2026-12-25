// The badge shows how many pages are joined; hovering the icon says what it found; clicking turns it off and on for the site.
const show = (tabId, { off, pages, status }) => {
  chrome.action.setBadgeText({ tabId, text: off ? 'off' : pages > 1 ? String(pages) : '' });
  chrome.action.setTitle({ tabId, title: `Infinite Pages: ${status ?? (off ? 'off for this site' : 'on')}.\nClick to turn it ${off ? 'on' : 'off'} for this site.` });
};
chrome.runtime.onMessage.addListener((msg, sender) => sender.tab && show(sender.tab.id, msg));
chrome.action.onClicked.addListener(async (tab) => {
  try { show(tab.id, await chrome.tabs.sendMessage(tab.id, 'toggle')); } catch {} // a page it can't run on
});

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  if (m.dock === 'how') return void reply({ how: 'toggle' }); // on or off per site, so there's no one state to show
  chrome.tabs.sendMessage(m.tabId, 'toggle').then((state) => { show(m.tabId, state); reply({ how: 'toggle', said: `Infinite Pages is ${state.off ? 'off' : 'on'} for this site.` }); }, () => reply({ how: 'toggle', said: "Infinite Pages can't run on this page." }));
  return true;
});
