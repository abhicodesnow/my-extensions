const $ = (id) => document.getElementById(id);
const NONE = chrome.tabs.SPLIT_VIEW_ID_NONE ?? -1;
const side = () => document.querySelector('[name=side]:checked').value;
let current, others = [];

async function send(message) {
  const { error } = await chrome.runtime.sendMessage({ ...message, current: current.id });
  if (error) $('status').textContent = error;
  else window.close();
}

function site(url) {
  try { const u = new URL(url); return u.host || u.protocol; } catch { return ''; }
}

function render() {
  const words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const found = others.filter(t => words.every(w => `${t.title} ${t.url}`.toLowerCase().includes(w)));
  $('tabs').replaceChildren(...found.map((t) => {
    const button = document.createElement('button');
    button.onclick = () => send({ add: t.id, side: side() });
    const icon = new URL(chrome.runtime.getURL('/_favicon/')); // from the browser's own cache, not the web
    icon.search = new URLSearchParams({ pageUrl: t.url, size: 32 });
    button.append(
      Object.assign(document.createElement('img'), { src: icon.href, alt: '' }),
      Object.assign(document.createElement('span'), { textContent: t.title || t.url }),
      Object.assign(document.createElement('span'), { className: 'site', textContent: site(t.url) + (t.windowId === current.windowId ? '' : ' · other window') }));
    const li = document.createElement('li');
    li.append(button);
    return li;
  }));
  $('status').textContent = found.length ? '' : others.length ? 'No matching tabs.' : 'Open another tab first, then come back.';
}

$('search').oninput = render;
document.onkeydown = (e) => {
  const list = [...document.querySelectorAll('li button')];
  const at = list.indexOf(document.activeElement);
  if (e.target.name === 'side') return; // arrows switch sides there
  if (e.key === 'ArrowDown') list[at + 1]?.focus();
  else if (e.key === 'ArrowUp') (list[at - 1] ?? $('search')).focus();
  else if (e.key === 'Enter' && e.target === $('search')) list[0]?.click();
  else return;
  e.preventDefault();
};
for (const radio of document.querySelectorAll('[name=side]')) radio.onchange = () => chrome.storage.local.set({ side: side() });
$('swap').onclick = () => send({ swap: true });
$('separate').onclick = () => send({ separate: true });

(async () => {
  [current] = await chrome.tabs.query({ active: true, currentWindow: true });
  const { side: saved } = await chrome.storage.local.get('side');
  if (saved) document.querySelector(`[value=${saved}]`).checked = true;
  const all = await chrome.tabs.query({ windowType: 'normal' });
  const split = current.splitViewId !== undefined && current.splitViewId !== NONE;
  const shown = split ? all.filter(t => t.splitViewId === current.splitViewId) : [current];
  const isGrid = (t) => t.url.startsWith(chrome.runtime.getURL('grid.html'));
  const grid = shown.find(isGrid);
  const copied = grid ? JSON.parse(decodeURIComponent(new URL(grid.url).hash.slice(1))).map(p => p.tab) : [];
  const count = shown.length + (grid ? copied.length - 1 : 0);
  $('split').hidden = !split;
  $('count').textContent = `${count} tabs are side by side.${count > 3 ? ' That\'s the most.' : ''}`;
  $('sides').hidden = split;
  $('note').hidden = count !== 2;
  if (split) $('search').placeholder = $('search').ariaLabel = count > 2 ? 'Add a fourth tab' : 'Add a third tab';
  $('pick').hidden = $('tabs').hidden = count > 3;
  if (count > 3) return $('swap').focus();
  others = all
    .filter(t => !shown.some(s => s.id === t.id) && !copied.includes(t.id) && !isGrid(t) && t.incognito === current.incognito)
    .sort((a, b) => b.lastAccessed - a.lastAccessed); // most recently used first
  render();
})();
