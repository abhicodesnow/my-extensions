// The icon turns the gestures off and on everywhere.
async function showState() {
  const { off } = await chrome.storage.local.get('off');
  await chrome.action.setBadgeText({ text: off ? 'off' : '' });
  await chrome.action.setTitle({ title: `Video Gestures: ${off ? 'off (click to turn on)' : 'on (click to turn off)'}` });
}
async function toggle() {
  const { off } = await chrome.storage.local.get('off');
  await chrome.storage.local.set({ off: !off });
  await showState();
}
chrome.action.onClicked.addListener(toggle);
chrome.runtime.onStartup.addListener(showState);
chrome.runtime.onInstalled.addListener(showState);

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  (async () => {
    if (m.dock === 'open') await toggle();
    reply({ how: 'toggle', off: !!(await chrome.storage.local.get('off')).off });
  })();
  return true;
});
