// Counts how long you look at each site: the tab in front, in the window you're using, while you're at the laptop.
importScripts('shared.js');
const AWAY = 120, EVERY = 2; // seconds without mouse or keys before you count as away; minutes between saves

let line = Promise.resolve(); // one change at a time, so none is lost
const queue = (f) => line = line.then(f).catch(console.error);

async function looking() {
  const win = await chrome.windows.getLastFocused().catch(() => null); if (!win?.focused || win.incognito) return null;
  const [tab] = await chrome.tabs.query({ active: true, windowId: win.id }), host = tab?.url && hostOf(tab.url); if (!host) return null;
  await unused(tab.id); // starts watching for the mouse and keys in a new page
  return { host, tab: tab.id, playing: tab.audible, at: Date.now() };
}
// Seconds since the mouse or keys were last used in a tab. Asked from the page itself, because chrome.idle always says "active" in Brave's snap on Wayland.
// It only notes the time, never which key. 0 if the page can't say, such as when it was just closed or is stuck.
const unused = (tabId) => Promise.race([new Promise((r) => setTimeout(r, 1000, 0)), chrome.scripting.executeScript({ target: { tabId, allFrames: true }, injectImmediately: true, func: () => {
  if (!globalThis.used) { used = top === window ? Date.now() : 1; for (const e of ['pointermove', 'pointerdown', 'keydown', 'wheel']) addEventListener(e, (x) => { if (x.isTrusted) used = Date.now(); }, { capture: true, passive: true }); }
  return (Date.now() - used) / 1000;
} }).then((frames) => Math.min(...frames.map((f) => f.result ?? Infinity)), () => 0)]);
const tick = () => queue(async () => {
  const { was } = await chrome.storage.session.get('was');
  if (was) {
    const away = was.playing ? 0 : Math.max(0, await unused(was.tab) - AWAY), seconds = Math.min((Date.now() - was.at) / 1000, EVERY * 60 + 30) - away; // a playing video needs no mouse; a longer gap means the laptop was asleep
    if (seconds > 0) { const day = dayOf(was.at), sites = (await chrome.storage.local.get(day))[day] ?? {}; sites[was.host] = (sites[was.host] ?? 0) + seconds; await chrome.storage.local.set({ [day]: sites }); }
  }
  await chrome.storage.session.set({ was: await looking() });
});

// The first time, the city is built from Brave's own history (90 days). It has no times, so a visit lasts until the next one, at most 10 minutes.
async function build() {
  const { since, began = Date.now() } = await chrome.storage.local.get(['since', 'began']); if (since) return;
  await chrome.storage.local.set({ began });
  const start = began - 90 * 864e5, pages = await chrome.history.search({ text: '', startTime: start, maxResults: 1e6 }), visits = [];
  for (let i = 0; i < pages.length; i += 200) await Promise.all(pages.slice(i, i + 200).map(async ({ url }) => { for (const v of await chrome.history.getVisits({ url })) if (v.visitTime >= start && v.visitTime < began && v.isLocal !== false) visits.push([v.visitTime, hostOf(url)]); }));
  visits.sort((a, b) => a[0] - b[0]);
  const days = {};
  visits.forEach(([at, host], i) => { if (host) { const sites = days[dayOf(at)] ??= {}; sites[host] = (sites[host] ?? 0) + Math.min(((visits[i + 1]?.[0] ?? began) - at) / 1000, 600); } });
  await queue(async () => {
    const counted = await chrome.storage.local.get(Object.keys(days));
    for (const day in counted) for (const host in counted[day]) days[day][host] = (days[day][host] ?? 0) + counted[day][host];
    await chrome.storage.local.set({ ...days, since: began });
  });
}

async function open() {
  const url = chrome.runtime.getURL('city.html'), [tab] = await chrome.tabs.query({ url });
  if (!tab) return void await chrome.tabs.create({ url });
  await chrome.tabs.update(tab.id, { active: true }); await chrome.windows.update(tab.windowId, { focused: true });
}
const start = () => { chrome.alarms.create('save', { periodInMinutes: EVERY }); tick(); build(); };
chrome.runtime.onInstalled.addListener(start);
chrome.runtime.onStartup.addListener(start);
chrome.alarms.onAlarm.addListener(tick);
chrome.tabs.onActivated.addListener(tick);
chrome.tabs.onUpdated.addListener((id, change, tab) => { if (tab.active && (change.url || 'audible' in change)) tick(); });
chrome.windows.onFocusChanged.addListener(tick);
chrome.action.onClicked.addListener(open);
chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (m.demolish) queue(async () => {
    const all = await chrome.storage.local.get(null), changed = {};
    for (const day in all) if (day.startsWith('d:') && m.demolish in all[day]) { delete all[day][m.demolish]; changed[day] = all[day]; }
    await chrome.storage.local.set(changed);
  }).then(reply);
  if (m.save) tick().then(reply); // so the city is up to date when you look at it
  return true;
});

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  if (m.dock === 'how') return void reply({ how: 'open' });
  open().then(() => reply({}));
  return true;
});
