// Draws the city: one district per kind of site, tallest buildings at the back so none is hidden.
const KINDS = [ // first match wins
  ['AI', '#8468b3', /chatgpt|openai|claude|anthropic|gemini|deepseek|perplexity|groq|grok|openrouter|huggingface|aistudio|copilot|notebooklm/],
  ['Study & code', '#2c858b', /codeforces|leetcode|codechef|atcoder|cses|kaggle|github|gitlab|stackoverflow|stackexchange|geeksforgeeks|hackerrank|developer\.|docs\.|w3schools|wikipedia|coursera|udemy|nptel|khanacademy|edx\.|arxiv|scholar|notebook|colab|overleaf|npmjs|pypi|localhost|\.edu\b|\.ac\./],
  ['Video & music', '#c44d3d', /youtube|netflix|primevideo|hotstar|jiocinema|sonyliv|zee5|twitch|vimeo|crunchyroll|spotify|soundcloud|music\.|jiosaavn/],
  ['Social & mail', '#d8873a', /instagram|facebook|twitter|^x\.com|reddit|linkedin|whatsapp|discord|telegram|threads|snapchat|quora|pinterest|mail\./],
  ['Shopping & money', '#cfa834', /amazon|flipkart|myntra|meesho|ajio|ebay|swiggy|zomato|blinkit|zepto|paytm|phonepe|razorpay|bank|makemytrip|irctc/],
  ['Search', '#5f86b5', /google\.|bing\.|duckduckgo|search\.brave/],
  ['Everything else', '#a3917c', /./],
];
const W = 34, H = 17, FLOOR = 7, MOST = 500; // half a plot's width and height, a floor's height, buildings drawn
const $ = (id) => document.getElementById(id), icon = (host) => `/_favicon/?pageUrl=${encodeURIComponent(`https://${host}`)}&size=32`;
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const draw = (tag, attrs = {}, ...kids) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };
const time = (s) => s < 60 ? 'under 1 min' : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h${s % 3600 >= 60 ? ` ${Math.floor(s % 3600 / 60)} min` : ''}`;
const date = (t) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const luck = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(), 16777619); return ((h ^ h >>> 13) >>> 0) % 1000 / 1000; }; // always the same for the same text
let span = 1, sites = [], picked = null, turn = 0;

const at = (x, y, z = 0) => [(x - y) * W, (x + y) * H - z], path = (...points) => `M${points.map((p) => p.map((n) => n.toFixed(1))).join('L')}Z`;
const flat = (x0, y0, x1, y1, z = 0) => path(at(x0, y0, z), at(x1, y0, z), at(x1, y1, z), at(x0, y1, z));
const box = (x0, y0, x1, y1, z0, z1) => [draw('path', { class: 'l', d: path(at(x0, y1, z0), at(x1, y1, z0), at(x1, y1, z1), at(x0, y1, z1)) }), draw('path', { class: 'r', d: path(at(x1, y1, z0), at(x1, y0, z0), at(x1, y0, z1), at(x1, y1, z1)) }), draw('path', { class: 't', d: flat(x0, y0, x1, y1, z1) })];
function panes(host, today, x0, y0, x1, y1, from, to) {
  const d = { on: '', off: '' };
  for (let f = from; f < to; f++) for (let c = 0; c < 6; c++) {
    const a = (c % 3 + .24) / 3, b = (c % 3 + .76) / 3, p = (u, z) => c < 3 ? at(x0 + (x1 - x0) * u, y1, z) : at(x1, y1 + (y0 - y1) * u, z), low = f * FLOOR + 2, high = low + 3.4;
    d[today && luck(`${host}${f}/${c}`) < .75 ? 'on' : 'off'] += path(p(a, low), p(b, low), p(b, high), p(a, high));
  }
  return Object.entries(d).filter(([, v]) => v).map(([k, v]) => draw('path', { class: k, d: v }));
}
function building({ host, today, floors, first }, x, y) {
  const gap = .13 + luck(host) * .08, a = x + gap, b = y + gap, c = x + 1 - gap, d = y + 1 - gap, g = draw('g'); let top = floors * FLOOR;
  if (!floors) { // a small house with a pitched roof
    top = 13; const m = (a + c) / 2; g.append(...box(a, b, c, d, 0, 7).slice(0, 2), ...panes(host, today, a, b, c, d, 0, 1), draw('path', { class: 'l', d: path(at(a, d, 7), at(c, d, 7), at(m, d, 17)) }), draw('path', { class: 't', d: path(at(c, d, 7), at(c, b, 7), at(m, b, 17), at(m, d, 17)) }));
  } else if (floors < 12) g.append(...box(a, b, c, d, 0, top), ...panes(host, today, a, b, c, d, 0, floors));
  else { const step = Math.round(floors * .68), i = .11; g.append(...box(a, b, c, d, 0, step * FLOOR), ...panes(host, today, a, b, c, d, 0, step), ...box(a + i, b + i, c - i, d - i, step * FLOOR, top), ...panes(host, today, a + i, b + i, c - i, d - i, step, floors)); }
  const [mx, my] = at(x + .5, y + .5, top), size = floors ? 20 : 15, up = first && floors ? 26 : floors ? 7 : 5;
  g.append(draw('path', { class: 'mast', d: `M${mx} ${my}V${my - up}` }), draw('rect', { class: 'sign', x: mx - size / 2, y: my - up - size, width: size, height: size, rx: 4 }), draw('image', { href: icon(host), x: mx - size / 2 + 2.5, y: my - up - size + 2.5, width: size - 5, height: size - 5 }));
  if (first && floors) g.append(draw('circle', { class: 'lamp', cx: mx, cy: my - up - size - 3, r: 2.2 }));
  return g;
}
const tree = (x, y) => { const [cx, cy] = at(x, y); return draw('g', {}, draw('path', { class: 'trunk', d: `M${cx} ${cy}v-7` }), draw('circle', { class: 'tree', cx, cy: cy - 11, r: 6 })); };

function city(grow) {
  const shown = sites.slice(0, MOST), rows = Math.max(3, Math.ceil(Math.sqrt(shown.length * .8))), ground = [], things = [], names = []; let x = .7;
  const tallest = (sites[0]?.seconds ?? 0) / 60, unit = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200].find((u) => tallest / u <= 36) ?? 3000;
  const groups = KINDS.map(([name, color]) => ({ name, color, all: shown.filter((s) => s.kind === name) })).filter((g) => g.all.length).sort((a, b) => b.all[0].seconds - a.all[0].seconds);
  for (const { name, color, all } of groups) {
    const wide = Math.ceil(all.length / rows); used = Math.ceil(all.length / wide) + .6; ground.push(draw('path', { class: 'land', d: flat(x - .06, .3, x + wide + .06, rows + .7) }), draw('path', { class: 'pave', d: flat(x - .06, .3, x + wide + .06, used) }));
    all.forEach((s, i) => {
      const px = x + i % wide, py = .5 + Math.floor(i / wide), g = draw('g', { class: 'site', 'data-host': s.host, style: `--c:${color};--late:${((px + py) * 28).toFixed()}ms` }, building({ ...s, floors: Math.floor(s.seconds / 60 / unit), first: !i }, px, py));
      things.push([px + py, g]);
    });
    for (let i = all.length; i < wide * rows; i++) if (luck(name + i) < .7) things.push([x + i % wide + .5 + Math.floor(i / wide), tree(x + i % wide + .5, 1 + Math.floor(i / wide))]);
    const [nx, ny] = at(x + wide / 2, rows + 1.25); names.push(draw('text', { class: 'district', x: nx, y: ny }, name));
    x += wide + .7;
  }
  const end = rows + 1, road = []; let r = .35; for (const { all } of groups.slice(0, -1)) { r += Math.ceil(all.length / rows) + .7; road.push(draw('path', { class: 'dash', d: `M${at(r, .3)}L${at(r, end - .3)}` })); }
  const slab = [draw('path', { class: 'edge', d: path(at(-.4, end + .4), at(x + .4, end + .4), at(x + .4, -.4), at(x + .4, -.4, -14), at(x + .4, end + .4, -14), at(-.4, end + .4, -14)) }), draw('path', { class: 'land', d: flat(-.4, -.4, x + .4, end + .4) }), draw('path', { class: 'road', d: flat(0, 0, x, end) })];
  const svg = $('city'); svg.style.setProperty('--name', `${Math.min(24, Math.max(13, (x + end) * W / 75))}px`); // a big city is drawn smaller, so its names must be bigger
  svg.replaceChildren(...slab, ...ground, ...road, ...things.sort((a, b) => a[0] - b[0]).map((t) => t[1]), ...names);
  svg.classList.toggle('grow', grow); svg.toggleAttribute('hidden', !shown.length);
  // Buildings at the back start higher on the screen than their height alone, so measure instead of guessing. The growing buildings must be full size for that.
  svg.classList.remove('grow'); const b = svg.getBBox(), w = Math.max(b.width, 420), h = Math.max(b.height, 320); if (grow) svg.classList.add('grow');
  svg.setAttribute('viewBox', [b.x - (w - b.width) / 2 - 8, b.y - (h - b.height) / 2 - 8, w + 16, h + 16]); svg.setAttribute('aria-label', `City with ${shown.length} buildings. The list has the same sites.`);
  $('key').textContent = shown.length ? `One floor = ${unit < 60 ? `${unit} min` : `${unit / 60} h`}. A small house = less. Lit windows = visited today.${sites.length > MOST ? ` The ${sites.length - MOST} smallest sites are only in the list.` : ''}` : '';
}

const from = () => span ? new Date().setHours(0, 0, 0, 0) - (span - 1) * 864e5 : 0;
async function show(grow) {
  const mine = ++turn; await chrome.runtime.sendMessage({ save: true }); const saved = await chrome.storage.local.get(null); if (mine !== turn) return;
  const first = dayOf(from() + 432e5), today = saved[dayOf(Date.now())] ?? {}, sum = {}, days = {}; // noon, so a clock change can't shift the day
  for (const day in saved) if (day.startsWith('d:') && (!span || day >= first)) for (const host in saved[day]) { sum[host] = (sum[host] ?? 0) + saved[day][host]; (days[host] ??= []).push(day.slice(2)); }
  sites = Object.entries(sum).filter(([, s]) => s >= 1).sort((a, b) => b[1] - a[1]).map(([host, seconds]) => ({ host, seconds, today: host in today, days: days[host].sort(), kind: KINDS.find((k) => k[2].test(host))[0] }));
  for (const b of $('spans').children) b.ariaPressed = String(+b.dataset.days === span);
  $('sum').textContent = `${time(sites.reduce((n, s) => n + s.seconds, 0))} on ${sites.length} ${sites.length === 1 ? 'site' : 'sites'}`;
  $('empty').hidden = !!sites.length; $('empty').textContent = saved.since ? 'Nothing here yet. Visit a site, then come back.' : 'Building your city from your history…';
  $('guess').textContent = saved.since && from() < saved.since ? `Times before ${new Date(saved.since).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} are estimated from Brave’s history.` : '';
  $('sites').replaceChildren(...sites.map((s) => { const b = make('button', { onclick: () => pick(s.host) }, make('img', { src: icon(s.host), width: 16, height: 16, alt: '', loading: 'lazy' }), make('span', { title: s.host }, s.host), make('time', {}, time(s.seconds)), make('i')); b.dataset.host = s.host; b.style.setProperty('--c', KINDS.find((k) => k[0] === s.kind)[1]); b.style.setProperty('--part', `${s.seconds / sites[0].seconds * 100}%`); return make('li', {}, b); }));
  city(grow); pick(picked);
}
async function pick(host) {
  const s = sites.find((x) => x.host === host); picked = s?.host ?? null; $('one').hidden = !s; $('all').hidden = !!s; mark(picked);
  if (!s) return;
  $('name').textContent = host; $('facts').textContent = `${time(s.seconds)}, on ${s.days.length === 1 ? date(s.days[0]) : `${s.days.length} days since ${date(s.days[0])}`}`;
  $('demolish').textContent = 'Demolish'; $('demolish').className = ''; $('pages').replaceChildren();
  const pages = (await chrome.history.search({ text: host, startTime: from(), maxResults: 2000 })).filter((p) => hostOf(p.url) === host).sort((a, b) => b.lastVisitTime - a.lastVisitTime).slice(0, 200); if (picked !== host) return;
  $('pages').replaceChildren(...pages.map((p) => make('li', {}, make('a', { href: p.url, target: '_blank', rel: 'noopener', title: p.url }, p.title || p.url), make('time', {}, new Date(p.lastVisitTime).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })))));
  if (!pages.length) $('pages').append(make('li', { className: 'small' }, 'Brave’s history has no pages from this site for these days.'));
}
const mark = (host) => { for (const g of $('city').querySelectorAll('.site')) g.classList.toggle('picked', g.dataset.host === host); };

$('spans').onclick = (e) => { if (e.target.dataset.days) { span = +e.target.dataset.days; show(true); } };
$('back').onclick = () => { const host = picked; pick(null); [...$('sites').querySelectorAll('button')].find((b) => b.dataset.host === host)?.focus(); };
$('demolish').onclick = async () => { if (!$('demolish').className) { $('demolish').className = 'sure'; $('demolish').textContent = `Click again to delete ${picked}’s time`; return; } await chrome.runtime.sendMessage({ demolish: picked }); picked = null; show(false); };
$('city').onclick = (e) => pick(e.target.closest('.site')?.dataset.host);
$('city').onpointermove = (e) => { const s = sites.find((x) => x.host === e.target.closest('.site')?.dataset.host); $('tip').hidden = !s; if (s) { $('tip').textContent = `${s.host}: ${time(s.seconds)}`; $('tip').style.left = `${Math.min(e.clientX + 14, innerWidth - $('tip').offsetWidth - 8)}px`; $('tip').style.top = `${e.clientY + 16}px`; } };
$('city').onpointerleave = () => { $('tip').hidden = true; };
$('sites').onpointerover = (e) => mark(e.target.closest('button')?.dataset.host); $('sites').onpointerleave = () => mark(picked);
const sky = () => { const h = new Date().getHours(); document.documentElement.dataset.sky = h < 5 || h >= 20 ? 'night' : h < 8 ? 'dawn' : h < 17 ? 'day' : 'dusk'; };
document.onvisibilitychange = () => { if (!document.hidden) { sky(); show(false); } };
chrome.storage.onChanged.addListener((c) => { if (c.since) show(true); }); // the first build is ready
sky(); show(true);
