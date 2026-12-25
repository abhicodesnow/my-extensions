const $ = (id) => document.getElementById(id);
const USUAL = ['instagram.com', 'facebook.com', 'x.com', 'reddit.com', 'netflix.com', 'primevideo.com', 'hotstar.com', 'twitch.tv'];
let state = {};

function draw() {
  const left = (state.until ?? 0) - Date.now(), on = left > 0;
  $('start').hidden = on; $('running').hidden = !on; $('block').classList.toggle('locked', on);
  if (on) document.querySelector('time').textContent = clock(left);
}
function drawAll() {
  const list = state.blocked ?? [], on = (state.until ?? 0) > Date.now();
  $('doing').textContent = state.goal ?? '';
  $('today').textContent = state.today?.day === new Date().toDateString() ? `Today: ${state.today.total} min` : '';
  $('list').replaceChildren(...list.map((entry) => {
    const li = document.createElement('li'), name = document.createElement('span'), x = document.createElement('button');
    name.textContent = name.title = entry; x.textContent = '×'; x.setAttribute('aria-label', `Unblock ${entry}`);
    x.onclick = () => save(list.filter((e) => e !== entry));
    li.append(name, x); return li;
  }));
  $('usual').hidden = USUAL.every((u) => list.includes(u));
  $('hint').textContent = on ? 'You can add to this list now, but not remove from it until the timer ends.' : 'A site blocks all its pages. A word blocks any page with it in the address or title.';
  draw();
}
const save = (blocked) => chrome.storage.local.set({ blocked: [...new Set(blocked)] });
const start = async (minutes) => { await chrome.storage.local.remove('done'); await chrome.storage.local.set({ minutes, goal: $('goal').value.trim(), until: Date.now() + minutes * 60000 }); };

for (const b of document.querySelectorAll('[data-min]')) b.onclick = () => start(+b.dataset.min);
$('start').onsubmit = (e) => { e.preventDefault(); start($('own').valueAsNumber); };
$('goal').onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); }; // Enter here shouldn't start a timer you haven't chosen
$('stop').onclick = () => chrome.storage.local.remove('until');
$('add').onsubmit = (e) => {
  e.preventDefault();
  const entry = cleanEntry($('entry').value);
  $('bad').hidden = !!entry;
  if (entry) { save([...(state.blocked ?? []), entry]); $('entry').value = ''; }
};
$('usual').onclick = () => save([...(state.blocked ?? []), ...USUAL]);
chrome.storage.onChanged.addListener((c) => { for (const k in c) state[k] = c[k].newValue; drawAll(); });
chrome.storage.local.get().then((s) => { state = s; drawAll(); setInterval(draw, 500); });
