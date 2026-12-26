// Passes a click on Run to the runner on this laptop, and turns the layout on or off.
const toggle = async () => chrome.storage.local.set({ off: !(await chrome.storage.local.get('off')).off });
chrome.action.onClicked.addListener(toggle);

async function run(job) {
  try {
    const r = await fetch('http://127.0.0.1:38418/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(job) });
    return r.ok ? await r.json() : { error: `The runner refused (${r.status}). Run helper/install.sh again.` };
  } catch { return { error: 'Can’t reach the runner. Run helper/install.sh in the leetforces folder once.' }; }
}
// Accepted code goes to your GitHub repo, through the same helper (save.py).
const helper = async (m) => { const { test } = await chrome.storage.local.get('test'); return run({ ...m, ...(test ? { test } : {}) }); }; // test: a throwaway repo
async function keep(save, hold) {
  const r = await helper({ save, hold });
  await chrome.storage.local.set({ synced: Date.now(), ...(r.error ? {} : { unsent: !r.pushed }) }); return r;
}
// Once a day, or when something still has to be sent. Also gets the ratings of new problems.
async function sync() {
  const { unsent, synced = 0 } = await chrome.storage.local.get(['unsent', 'synced']); if (unsent || Date.now() - synced > 864e5) await keep({ sync: true });
}

// --- Submitting happens in a tab of its own, because Codeforces' pages refuse to load inside another page.
const jobs = async () => (await chrome.storage.session.get('jobs')).jobs ?? {};
let queue = Promise.resolve(); // one change at a time, so that none is lost
const change = (f) => (queue = queue.catch(() => {}).then(async () => { const all = await jobs(), r = f(all); await chrome.storage.session.set({ jobs: all }); return r; }));

async function open({ url, ...job }, home) {
  const tab = await chrome.tabs.create({ url: 'about:blank', active: false, openerTabId: home.id, windowId: home.windowId, index: home.index + 1 });
  await change((all) => { all[tab.id] = { ...job, home: home.id }; });
  await chrome.tabs.update(tab.id, { url }); return tab.id;
}
async function finish(id, answer) { // the job goes first, so that closing the tab isn't taken for you closing it
  const job = await change((all) => { const j = all[id]; delete all[id]; return j; }); if (!job) return;
  chrome.tabs.sendMessage(job.home, { submitted: answer }).catch(() => {});
  const tab = await chrome.tabs.get(id).catch(() => null);
  if (tab?.active) await chrome.tabs.update(job.home, { active: true }).catch(() => {});
  if (tab) await chrome.tabs.remove(id).catch(() => {});
}
async function fromTab(m, id) {
  const job = (await jobs())[id]; if (!job) return null;
  if (m === 'job') return job;
  if (m === 'sent') return change((all) => { if (all[id]) { all[id].sent = true; delete all[id].code; } });
  if (m.show) { await chrome.tabs.update(id, { active: true }); chrome.tabs.sendMessage(job.home, { note: m.show }).catch(() => {}); }
  if (m.done) await finish(id, m.done);
}
chrome.tabs.onRemoved.addListener(async (id) => { const job = (await jobs())[id]; if (job) finish(id, { closed: true, sent: job.sent }); });

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.tab && sender.origin === 'https://codeforces.com') {
    if (m.submit?.url.startsWith('https://codeforces.com/')) { open(m.submit, sender.tab).then(reply, () => reply()); return true; }
    if (m.look) { fromTab({ show: 'Codeforces is taking long. See what its tab says.' }, m.look).then(reply); return true; }
    if (m.save) { keep(m.save, m.hold).then(reply); return true; }
    if (m.have) { helper({ save: { have: true } }).then(reply); return true; }
    if (m.sync) { sync(); return; }
    if (m.tab) { fromTab(m.tab, sender.tab.id).then(reply); return true; }
  }
  if (!m.run || !sender.url?.startsWith(chrome.runtime.getURL('ide.html'))) return;
  run(m.run).then(reply);
  return true;
});

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  (async () => {
    if (m.dock === 'open') await toggle();
    reply({ how: 'toggle', off: !!(await chrome.storage.local.get('off')).off });
  })();
  return true;
});
