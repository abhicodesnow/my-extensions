const main = document.querySelector('main');
const el = (tag, props, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

function row(bm) {
  const go = el('button', { className: 'go' },
    el('span', { textContent: bm.label }),
    el('time', { textContent: new Date(bm.created).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) }));
  go.onclick = async () => {
    await chrome.runtime.sendMessage({ type: 'open', id: bm.id });
    window.close();
  };
  const remove = el('button', { className: 'remove', textContent: '×', title: 'Delete' });
  remove.setAttribute('aria-label', `Delete bookmark: ${bm.label}`);
  remove.onclick = async () => {
    await chrome.storage.local.remove(bm.id);
    render();
  };
  return el('li', {}, go, remove);
}

async function render() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const here = tab?.url ? pageKey(tab.url) : null;
  const all = Object.values(await chrome.storage.local.get()).sort((a, b) => b.created - a.created);
  const pages = Map.groupBy(all, (bm) => bm.page);
  const order = [...pages.keys()].sort((a, b) => (b === here) - (a === here));
  main.replaceChildren(...order.flatMap((page) => [
    el('h2', { textContent: page === here ? 'This page' : pages.get(page)[0].title }),
    el('ul', {}, ...pages.get(page).map(row)),
  ]));
  if (!all.length) main.append(el('h2', { textContent: 'No bookmarks yet' }));
  const key = (await chrome.commands.getAll()).find((c) => c.name === 'save')?.shortcut;
  document.querySelector('footer').textContent =
    `To add one, right-click any text and choose “Bookmark this spot”${key ? `, or point at it and press ${key}` : ''}.`;
}
render().then(() => main.querySelector('button')?.focus());
