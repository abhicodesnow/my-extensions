// Does the work here, because the popup closes as soon as the tabs change.
const NONE = chrome.tabs.SPLIT_VIEW_ID_NONE ?? -1;
const NO_GROUP = -1;

async function separate(tab) {
  if (tab.splitViewId !== NONE) await chrome.tabs.unsplit(tab.splitViewId);
}

async function join(currentId, otherId, side) {
  if (!chrome.tabs.createSplit) throw new Error('This browser can\'t do this yet. Update Brave and restart it.');
  for (const id of [currentId, otherId]) await separate(await chrome.tabs.get(id));
  let current = await chrome.tabs.get(currentId);
  const other = await chrome.tabs.get(otherId);
  // The browser only joins neighbours, so bring the other tab next to this one. Moving a tab doesn't reload it.
  if (other.windowId !== current.windowId) await chrome.tabs.move(otherId, { windowId: current.windowId, index: -1 });
  if (other.pinned !== current.pinned) await chrome.tabs.update(otherId, { pinned: current.pinned });
  if (current.groupId !== NO_GROUP) await chrome.tabs.group({ groupId: current.groupId, tabIds: otherId });
  else if ((await chrome.tabs.get(otherId)).groupId !== NO_GROUP) await chrome.tabs.ungroup(otherId);
  current = await chrome.tabs.get(currentId);
  const before = (await chrome.tabs.get(otherId)).index < current.index; // taking it out shifts this tab left
  await chrome.tabs.move(otherId, { index: current.index - (before ? 1 : 0) + (side === 'right' ? 1 : 0) });
  await chrome.tabs.createSplit(side === 'right' ? [currentId, otherId] : [otherId, currentId]);
  await chrome.tabs.update(currentId, { active: true });
}

async function partner(tab) {
  if (tab.splitViewId === NONE) return;
  return (await chrome.tabs.query({ windowId: tab.windowId })).find(t => t.splitViewId === tab.splitViewId && t.id !== tab.id);
}

async function swap(currentId) {
  const current = await chrome.tabs.get(currentId);
  const other = await partner(current);
  await join(currentId, other.id, other.index > current.index ? 'left' : 'right');
}

// The browser joins two tabs at most. For 3 or 4, one half is grid.html, which shows copies of the other tabs.
const GRID = chrome.runtime.getURL('grid.html');
const isGrid = (t) => t.url.startsWith(GRID);
const panesOf = (grid) => JSON.parse(decodeURIComponent(new URL(grid.url).hash.slice(1)));

async function copy(tab) {
  if (!/^https?:/.test(tab.url)) throw new Error(`"${tab.title}" isn't an ordinary web page, so it can't be one of 3 or 4.`);
  let url = tab.url;
  if (!tab.discarded) { // stop the original, or its sound plays twice
    const [top] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, allFrames: true }, injectImmediately: true,
      func: () => { const all = [...document.querySelectorAll('video, audio')]; all.forEach(m => m.pause()); return all[0]?.currentTime; },
    }).catch(() => []);
    const u = new URL(url);
    if (top?.result > 1 && u.hostname.endsWith('youtube.com') && u.pathname === '/watch') {
      u.searchParams.set('t', `${Math.floor(top.result)}s`);
      url = u.href;
    }
  }
  return { tab: tab.id, url, title: tab.title };
}

async function add(currentId, otherId, side) {
  const current = await chrome.tabs.get(currentId);
  const beside = await partner(current);
  if (!beside) return join(currentId, otherId, side);
  const grid = [current, beside].find(isGrid);
  if (grid && panesOf(grid).length > 2) throw new Error('4 tabs is the most.');
  const extra = await chrome.tabs.get(otherId);
  if (grid) return chrome.runtime.sendMessage({ to: grid.id, pane: await copy(extra) });
  const panes = [await copy(beside), await copy(extra)];
  const made = await chrome.tabs.create({ windowId: current.windowId, active: false, url: `${GRID}#${encodeURIComponent(JSON.stringify(panes))}` });
  await join(currentId, made.id, beside.index < current.index ? 'left' : 'right');
}

// The tab a copy came from. If you've gone to another page in the copy, that page gets its own tab, so it isn't lost.
async function original(pane, windowId) {
  const bare = (url) => url.replace(/[?&]t=\d+s/, '');
  const same = (await chrome.tabs.query({})).filter(t => bare(t.url) === bare(pane.url));
  const found = same.find(t => t.id === pane.tab) ?? same.find(t => t.splitViewId === NONE);
  return (found ?? await chrome.tabs.create({ windowId, url: pane.url, active: false })).id;
}

async function separateAll(tab) {
  const beside = await partner(tab);
  const grid = [tab, beside].find(t => t && isGrid(t));
  if (!grid) return separate(tab);
  for (const pane of panesOf(grid)) await original(pane, grid.windowId);
  await chrome.tabs.update((grid === tab ? beside : tab).id, { active: true });
  await chrome.tabs.remove(grid.id);
}

// Only one copy would be left, so go back to two real tabs.
async function backToTwo(grid, stays) {
  const main = await partner(grid);
  const id = await original(stays, grid.windowId);
  if (main) await join(main.id, id, grid.index < main.index ? 'left' : 'right');
  else await chrome.tabs.update(id, { active: true });
  await chrome.tabs.remove(grid.id);
}

async function takeOut(grid, pane, stays) {
  await original(pane, grid.windowId);
  if (stays) await backToTwo(await chrome.tabs.get(grid.id), stays);
}

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  const job = m.takeOut ? takeOut(sender.tab, m.takeOut, m.stays)
    : m.add ? add(m.current, m.add, m.side) : m.swap ? swap(m.current) : chrome.tabs.get(m.current).then(separateAll);
  job.then(() => reply({}), (e) => reply({ error: e.message }));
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
