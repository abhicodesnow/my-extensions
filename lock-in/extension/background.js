// The timer is one saved number, `until`. This keeps the minutes on the icon and records a finished session; pages check the clock themselves.
async function run() {
  const { until, minutes, goal, today } = await chrome.storage.local.get(['until', 'minutes', 'goal', 'today']);
  const left = until - Date.now();
  if (left > 0) {
    chrome.alarms.create('end', { when: until });
    chrome.alarms.create('minute', { periodInMinutes: 1 });
    chrome.action.setBadgeBackgroundColor({ color: '#2e7d5b' });
    chrome.action.setBadgeText({ text: String(Math.ceil(left / 60000)) });
    return;
  }
  await chrome.alarms.clearAll();
  chrome.action.setBadgeText({ text: '' });
  if (!until) return; // ended early, or never started
  const day = new Date(until).toDateString(), before = today?.day === day ? today : { sessions: 0, total: 0 };
  const now = { day, sessions: before.sessions + 1, total: before.total + minutes };
  await chrome.storage.local.set({ today: now, done: { at: until, minutes, goal, sessions: now.sessions, total: now.total } });
  await chrome.storage.local.remove('until');
  if (left > -120000) chrome.notifications.create('done', { type: 'basic', iconUrl: 'icon.png', title: 'You did it!', message: `${minutes} minutes locked in. Take a break.` }); // not hours later, if the browser was closed
}
let last = Promise.resolve(); // one at a time, or two alarms together would count a session twice
const sync = () => (last = last.then(run, run));

chrome.alarms.onAlarm.addListener(sync);
chrome.storage.onChanged.addListener((c) => { if (c.until) sync(); });
chrome.runtime.onStartup.addListener(sync);
chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  sync();
  if (reason !== 'install' && reason !== 'update') return;
  // Tabs that are already open don't get the scripts by themselves. The browser's own pages refuse them, which is fine.
  for (const { matches, js, css } of chrome.runtime.getManifest().content_scripts) {
    for (const tab of await chrome.tabs.query({ url: matches })) {
      const target = { tabId: tab.id };
      chrome.scripting.insertCSS({ target, files: css }).catch(() => {});
      chrome.scripting.executeScript({ target, files: js }).catch(() => {});
    }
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
  open().then(() => reply({}), (e) => reply({ error: e.message }));
  return true;
});
