// The icon and Alt+H switch the shield off and on.
async function show() {
  const { off } = await chrome.storage.local.get('off');
  chrome.action.setBadgeText({ text: off ? 'off' : '' });
  chrome.action.setTitle({ title: `WhatsApp shield: ${off ? 'off' : 'on'} (Alt+H)` });
}
async function toggle() {
  const { off } = await chrome.storage.local.get('off');
  await chrome.storage.local.set({ off: !off });
}
chrome.action.onClicked.addListener(toggle);
chrome.commands.onCommand.addListener((c) => c === 'toggle' && toggle());
chrome.storage.onChanged.addListener(show);
// Always back on when the browser starts, so it can't be left off by accident.
chrome.runtime.onStartup.addListener(() => chrome.storage.local.remove('off'));
chrome.runtime.onInstalled.addListener(show);

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  (async () => {
    if (m.dock === 'open') await toggle();
    reply({ how: 'toggle', off: !!(await chrome.storage.local.get('off')).off });
  })();
  return true;
});
