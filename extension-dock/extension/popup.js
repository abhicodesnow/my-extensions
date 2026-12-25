const $ = (id) => document.getElementById(id);
let installed = [], groups = [], how = {}, renaming = null, dragged = null;
const byId = (id) => installed.find((e) => e.id === id);
const locked = (e) => !e.mayDisable || LOCKED.includes(e.name);
const say = (text) => { $('say').textContent = text; };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const icon = (e) => e.icons?.filter((i) => i.size >= 32).sort((a, b) => a.size - b.size)[0]?.url ?? e.icons?.at(-1)?.url ?? 'icon.png';

async function load() {
  installed = (await chrome.management.getAll()).filter((e) => e.type === 'extension' && e.id !== chrome.runtime.id);
  const saved = await chrome.storage.local.get(['groups', 'how']);
  groups = arrange(saved.groups, installed); how = saved.how ?? {};
  draw();
}
const save = () => { draw(); return chrome.storage.local.set({ groups }); };

// Our own extensions say how they open: with a click here, or only with their shortcut. Asked once per version.
async function ask() {
  await Promise.all(installed.filter((e) => e.enabled && e.installType === 'development' && (how[e.id]?.version !== e.version || how[e.id].how === 'toggle')).map(async (e) => {
    const answer = await Promise.race([chrome.runtime.sendMessage(e.id, { dock: 'how' }).catch(() => null), new Promise((r) => setTimeout(r, 2000, null))]);
    if (answer) how[e.id] = { ...answer, version: e.version };
  }));
  await chrome.storage.local.set({ how });
  if (!renaming && !dragged) draw(); // "off" marks
}

async function launch(e) {
  if (!e.enabled) return say(`${e.name} is off. Right-click it to turn it on.`);
  if (e.installType === 'development' && !how[e.id]) await asking;
  const h = how[e.id];
  if (h?.how === 'open') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    await chrome.runtime.sendMessage({ open: e.id, name: e.name, windowId: tab.windowId, tabId: tab.id }).catch(() => {});
    return window.close();
  }
  if (h?.how === 'toggle') { // these have no window: a click switches them, as on their own button
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const now = await chrome.runtime.sendMessage(e.id, { dock: 'open', tabId: tab.id, windowId: tab.windowId }).catch(() => null);
    if (!now) return say(`${e.name} didn't answer. Reload it in brave://extensions.`);
    how[e.id] = { ...now, version: e.version }; draw();
    return say(now.said ?? `${e.name} is ${now.off ? 'paused' : 'working again'}.`);
  }
  if (h?.how === 'key') return say(h.key ? `${e.name}: close this and press ${h.key} on the page.` : `${e.name} has no shortcut yet. Set one in brave://extensions/shortcuts.`);
  if (e.installType === 'development') return say(`${e.name} works by itself on pages. There's nothing to open.`);
  say(`${e.name} only opens from its own button, so keep that one pinned.${e.optionsUrl ? ' Right-click for its settings.' : ''}`);
}
const turn = (e, on) => chrome.management.setEnabled(e.id, on).catch((x) => say(`${e.name}: ${x.message}`));
function move(id, to, before) {
  if (id === before) return;
  for (const g of groups) g.ids = g.ids.filter((x) => x !== id);
  to.ids.splice(before ? to.ids.indexOf(before) : to.ids.length, 0, id);
  save();
}

function menu(items, x, y) {
  $('menu').replaceChildren(...items.filter(Boolean).map(([label, run]) => (run === undefined ? el('p', { textContent: label }) : el('button', { textContent: label, role: 'menuitem', disabled: !run, onclick: () => { $('menu').hidePopover(); run(); } }))));
  $('menu').showPopover();
  $('menu').style.left = `${Math.min(x, innerWidth - 208)}px`; $('menu').style.top = `${Math.max(4, Math.min(y, innerHeight - $('menu').offsetHeight - 6))}px`;
  $('menu').querySelector('button:enabled')?.focus();
}
const tileMenu = (e, g, x, y) => menu([
  [e.enabled ? (locked(e) ? 'Protected: stays on' : 'Turn off') : 'Turn on', e.enabled && locked(e) ? null : () => turn(e, !e.enabled)],
  e.optionsUrl && e.enabled && ['Settings', () => chrome.tabs.create({ url: e.optionsUrl })],
  ['Details in the browser', () => chrome.tabs.create({ url: `chrome://extensions/?id=${e.id}` })],
  groups.length > 1 && ['Move to'], ...groups.filter((o) => o !== g).map((o) => [o.name, () => move(e.id, o)]),
], x, y);
const groupMenu = (g, i, x, y) => menu([
  ['Rename', () => { renaming = g; draw(); }],
  i > 0 && ['Move up', () => { groups.splice(i - 1, 0, ...groups.splice(i, 1)); save(); }],
  i < groups.length - 1 && ['Move down', () => { groups.splice(i + 1, 0, ...groups.splice(i, 1)); save(); }],
  groups.length > 1 && [g.ids.length ? `Delete, and move all to ${groups[i ? i - 1 : 1].name}` : 'Delete', () => { groups[i ? i - 1 : 1].ids.push(...g.ids); groups.splice(i, 1); save(); }],
], x, y);

function tile(e, g) {
  const t = el('button', { className: `tile${e.enabled ? '' : ' off'}`, title: e.description || e.name, draggable: true, onclick: () => launch(e) }, el('img', { src: icon(e), alt: '' }), el('span', { textContent: (e.shortName || e.name) + (e.enabled && how[e.id]?.off ? ' (paused)' : '') }));
  t.dataset.id = e.id;
  t.oncontextmenu = (ev) => { ev.preventDefault(); const r = t.getBoundingClientRect(); tileMenu(e, g, ev.clientX || r.left + 20, ev.clientY || r.bottom); };
  t.ondragstart = (ev) => { dragged = e.id; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', e.name); t.classList.add('dragging'); };
  t.ondragend = () => { dragged = null; draw(); };
  return t;
}
function draw() {
  const q = $('find').value.trim().toLowerCase(), top = $('groups').scrollTop;
  $('groups').replaceChildren(...groups.map((g, i) => {
    const all = g.ids.map(byId).filter(Boolean), list = all.filter((e) => e.name.toLowerCase().includes(q));
    if (q && !list.length) return '';
    const s = el('section');
    const name = renaming === g ? el('input', { type: 'text', value: g.name, maxLength: 40, ariaLabel: 'Group name' }) : el('h2', { textContent: g.name });
    if (renaming === g) {
      const done = (keep) => { if (renaming !== g) return; renaming = null; if (keep && name.value.trim()) g.name = name.value.trim(); save(); };
      name.onblur = () => done(true);
      name.onkeydown = (ev) => { if (ev.key === 'Enter') done(true); if (ev.key === 'Escape') { ev.preventDefault(); done(false); } };
      requestAnimationFrame(() => { name.focus(); name.select(); });
    }
    const more = el('button', { className: 'more', textContent: '⋯', ariaLabel: `More for ${g.name}` });
    more.onclick = () => { const r = more.getBoundingClientRect(); groupMenu(g, i, r.right - 200, r.bottom + 2); };
    const on = all.filter((e) => e.enabled).length;
    s.append(el('div', { className: 'head' }, name, el('span', { className: 'count', textContent: on === all.length ? `${all.length || ''}` : `${on} of ${all.length} on` }), more), el('div', { className: 'tiles' }, ...list.map((e) => tile(e, g))));
    s.ondragover = (ev) => { if (!dragged) return; ev.preventDefault(); s.classList.add('drop'); };
    s.ondragleave = (ev) => { if (!s.contains(ev.relatedTarget)) s.classList.remove('drop'); };
    s.ondrop = (ev) => { ev.preventDefault(); if (dragged) move(dragged, g, ev.target.closest('.tile')?.dataset.id); };
    return s;
  }));
  $('groups').scrollTop = top;
}

$('find').oninput = draw;
$('find').onkeydown = (e) => { if (e.key === 'Enter') document.querySelector('.tile')?.click(); };
$('add').onclick = () => { const g = { name: 'New group', ids: [] }; groups.unshift(g); renaming = g; save(); $('groups').scrollTop = 0; };
for (const ev of ['onEnabled', 'onDisabled', 'onInstalled', 'onUninstalled']) chrome.management[ev].addListener(load);
const asking = load().then(ask);
chrome.storage.session.get('notice').then(({ notice }) => { if (notice) { say(notice); chrome.storage.session.remove('notice'); } });
