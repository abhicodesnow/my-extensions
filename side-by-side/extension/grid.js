// One half of a 3- or 4-tab view: copies of 2 or 3 tabs, stacked. The list lives in the address, so it survives a restart.
const main = document.getElementById('panes');
const SMALLEST = 80;
let me;
const panes = []; // { tab, url, title, section, iframe, name, frame, retried }

function save() {
  const list = panes.map(({ tab, url, title }) => ({ tab, url, title }));
  history.replaceState(null, '', `#${encodeURIComponent(JSON.stringify(list))}`);
  document.title = panes.map(p => p.title).join(' + ');
  for (const p of panes) p.name.textContent = p.iframe.title = p.title;
}

function evenOut() { for (const p of panes) p.section.style.flexGrow = ''; }

// Moves the divider above this section to y.
function resize(section, y) {
  const heights = panes.map(p => p.section.offsetHeight); // read them all before changing any
  panes.forEach((p, i) => { p.section.style.flexGrow = heights[i]; });
  const above = section.previousElementSibling;
  const both = above.offsetHeight + section.offsetHeight;
  const height = Math.max(SMALLEST, Math.min(both - SMALLEST, y - above.getBoundingClientRect().top));
  above.style.flexGrow = height;
  section.style.flexGrow = both - height;
}

function show({ tab, url, title }) {
  if (!/^https?:/.test(url) || panes.length > 2) return;
  const make = (tag, props) => Object.assign(document.createElement(tag), props);
  const section = make('section');
  const divider = make('div', { className: 'divider', role: 'separator', tabIndex: 0, ariaLabel: 'Resize', ariaOrientation: 'horizontal' });
  const drag = (on) => document.body.classList.toggle('dragging', on);
  divider.onpointerdown = (e) => { divider.setPointerCapture(e.pointerId); drag(true); };
  divider.onpointermove = (e) => { if (divider.hasPointerCapture(e.pointerId)) resize(section, e.clientY); };
  divider.onlostpointercapture = () => drag(false);
  divider.onkeydown = (e) => {
    const step = { ArrowUp: -30, ArrowDown: 30 }[e.key];
    if (step) { e.preventDefault(); resize(section, section.getBoundingClientRect().top + step); }
  };
  const bar = make('div', { className: 'bar' });
  const name = make('span');
  const close = make('button', { textContent: '✕', title: 'Take this one out', ariaLabel: 'Take this one out' });
  bar.append(name, close);
  // No camera, microphone or location here: allowing one copy would allow them all.
  const iframe = make('iframe', { allow: 'fullscreen; autoplay; encrypted-media; picture-in-picture; clipboard-write' });
  const pane = { tab, url, title, section, iframe, name };
  close.onclick = () => takeOut(pane);
  section.append(divider, bar, iframe);
  main.append(section);
  panes.push(pane);
  evenOut();
  save();
  loadNext();
}

// One at a time, so the next new frame id always belongs to the pane being loaded.
let loading;
function loadNext() {
  if (loading && panes.includes(loading) && loading.frame === undefined) return;
  loading = panes.find(p => p.frame === undefined);
  if (loading) loading.iframe.src = loading.url;
}

function takeOut(pane) {
  const { tab, url, title } = pane;
  const rest = panes.filter(p => p !== pane);
  const stays = rest.length === 1 ? { tab: rest[0].tab, url: rest[0].url, title: rest[0].title } : undefined;
  chrome.runtime.sendMessage({ takeOut: { tab, url, title }, stays });
  if (stays) return; // the background closes this page
  panes.splice(panes.indexOf(pane), 1);
  pane.section.remove();
  evenOut();
  save();
  loadNext();
}

const onPane = (event, fn) => event.addListener((d) => {
  if (d.tabId !== me || d.parentFrameId !== 0) return;
  const pane = panes.find(p => p.frame === d.frameId);
  if (pane || event === chrome.webNavigation.onBeforeNavigate) fn(d, pane);
});

async function moved(d, pane) {
  pane.url = d.url;
  save();
  await new Promise(r => setTimeout(r, 500)); // sites set the title a moment later
  const [got] = await chrome.scripting.executeScript({ target: { tabId: me, frameIds: [d.frameId] }, func: () => document.title }).catch(() => []);
  if (got?.result && panes.includes(pane)) { pane.title = got.result; save(); }
}

onPane(chrome.webNavigation.onBeforeNavigate, (d, pane) => {
  if (pane || !loading) return;
  loading.frame = d.frameId;
  loadNext();
});
onPane(chrome.webNavigation.onCompleted, moved);
onPane(chrome.webNavigation.onHistoryStateUpdated, moved);
onPane(chrome.webNavigation.onReferenceFragmentUpdated, moved);
// A link to another site that refuses frames: load it from here instead, where the rules below apply.
onPane(chrome.webNavigation.onErrorOccurred, (d, pane) => {
  if (!/BLOCKED_BY_(RESPONSE|CSP)/.test(d.error) || pane.retried === d.url) return;
  pane.retried = d.url;
  pane.iframe.src = d.url;
});

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== chrome.runtime.id || m.to !== me) return;
  ready.then(() => { show(m.pane); reply({}); }); // not before the first ones are in
  return true;
});

const ready = (async () => {
  me = (await chrome.tabs.getCurrent()).id;
  const grids = (await chrome.tabs.query({})).filter(t => t.url.startsWith(chrome.runtime.getURL('grid.html'))).map(t => t.id);
  // Many sites refuse to be shown in a frame. Lift that only for a pane itself, and for a site moving around within
  // its pane. A site in a pane still can't frame a different site that refuses it.
  const action = { type: 'modifyHeaders', responseHeaders: ['x-frame-options', 'content-security-policy'].map(header => ({ header, operation: 'remove' })) };
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [1, 2],
    addRules: [
      { id: 1, action, condition: { resourceTypes: ['sub_frame'], initiatorDomains: [chrome.runtime.id] } },
      { id: 2, action, condition: { resourceTypes: ['sub_frame'], domainType: 'firstParty', tabIds: [...new Set([...grids, me])] } },
    ],
  });
  JSON.parse(decodeURIComponent(location.hash.slice(1)) || '[]').forEach(show);
})();
