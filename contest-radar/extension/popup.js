const $ = (id) => document.getElementById(id);
const SITES = { cf: 'Codeforces', lc: 'LeetCode', cc: 'CodeChef' };
const BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7 2.5 8h-17C3.5 16 6 15 6 9M10 21h4"/><path class="slash" d="M4 3l16 18"/></svg>';
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const when = (t) => new Date(t * 1000).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const clock = (t) => new Date(t * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
let state;

function left(ms) {
  const m = Math.ceil(ms / 60000), d = Math.floor(m / 1440), h = Math.floor(m / 60) % 24;
  return d ? `${d}d ${h}h` : h ? `${h}h ${m % 60}m` : `${m} min`;
}
function draw() {
  $('down').hidden = !!state; $('up').hidden = !state;
  if (!state) return;
  const now = Date.now(), c = next(state);
  $('next').className = c && c.start * 1000 - now < 3600e3 ? 'hot' : '';
  $('next').replaceChildren(...(c ? [el('b', { textContent: left(c.start * 1000 - now) }), `until ${c.name}`] : ['Nothing coming up with its alarm on.']));
  $('stop').hidden = !state.ringing;
  const shown = state.contests.filter((x) => state.sites[x.site]);
  $('list').replaceChildren(...shown.map((x) => {
    const live = x.start * 1000 <= now;
    const bell = el('button', { className: 'bell', innerHTML: BELL, ariaPressed: String(x.on), ariaLabel: `Alarm for ${x.name}`, title: x.on ? 'Alarm on' : 'Alarm off', onclick: () => send({ contest: x.id, on: !x.on }) });
    return el('li', { className: x.on ? '' : 'off' },
      el('a', { href: x.url, target: '_blank' }, el('strong', { textContent: x.name }), el('small', { textContent: `${SITES[x.site]} · ${when(x.start)} · ${left((x.end - x.start) * 1000)}` })),
      el('time', { className: live ? 'live' : 'dim', textContent: live ? `until ${clock(x.end)}` : left(x.start * 1000 - now) }), ...(live ? [] : [bell]));
  }));
  if (!$('sites').children.length) $('sites').append(...Object.entries(SITES).map(([id, name]) => el('label', {}, el('input', { type: 'checkbox', id, onchange: (e) => send({ site: id, on: e.target.checked }) }), name)));
  for (const id in SITES) $(id).checked = state.sites[id];
  $('minutes').value = state.minutes;
  const old = Object.keys(SITES).filter((id) => state.sites[id] && now / 1000 - (state.checked[id] ?? 0) > 3 * 3600).map((id) => SITES[id]);
  $('note').hidden = !old.length; $('note').textContent = `Couldn't check ${old.join(' or ')} in the last 3 hours, so new contests there may be missing.`;
}
async function send(change) {
  state = await radar(change).catch(() => null);
  const focus = document.activeElement?.ariaLabel;
  draw(); badge(state);
  if (focus) document.querySelector(`[aria-label="${CSS.escape(focus)}"]`)?.focus();
}
$('minutes').onchange = (e) => send({ minutes: +e.target.value });
$('test').onclick = () => send({ test: true });
$('stop').onclick = async () => { await send({ stop: true }); setTimeout(send, 600); };
send(); setInterval(send, 5000);
