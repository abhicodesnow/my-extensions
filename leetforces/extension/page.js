// Rearranges a Codeforces problem page: the problem on the left, the editor (ide.html) on the right.
const html = document.documentElement, IDE = chrome.runtime.getURL('ide.html');
const where = location.pathname.match(/^(.*?)\/(?:problemset\/problem\/(\d+)|(contest|gym)\/(\d+)\/problem)\/(\w+)/);
const [, before, setId, kind, roundId, index] = where ?? [], round = setId ?? roundId;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let frame, about; // about: what GitHub gets to know of the problem
const tell = (m) => frame.contentWindow.postMessage(m, new URL(IDE).origin);

chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.off) location.reload(); else if (c.dark) html.classList.toggle('lf-dark', c.dark.newValue); });
chrome.storage.local.get(['off', 'dark', 'left']).then(async (s) => {
  if (s.off || !where) return;
  html.classList.add('lf'); html.classList.toggle('lf-dark', s.dark ?? matchMedia('(prefers-color-scheme: dark)').matches);
  if (document.readyState === 'loading') await new Promise((r) => document.addEventListener('DOMContentLoaded', r, { once: true }));
  const problem = document.querySelector('.problem-statement');
  if (!problem) return html.classList.remove('lf', 'lf-dark'); // a PDF, a login page, or a check that you're human
  build(problem, s.left);
});

const lines = (pre) => { // newer problems have a <div> for each line, older ones a <br>
  const rows = pre.querySelectorAll('.test-example-line'); if (rows.length) return [...rows].map((d) => d.textContent).join('\n') + '\n';
  const copy = pre.cloneNode(true); copy.querySelectorAll('br').forEach((b) => b.replaceWith('\n')); return copy.textContent.replace(/^\n/, '').trimEnd() + '\n';
};
const limit = (problem, name, usual) => parseFloat(problem.querySelector(`.${name}`)?.lastChild?.textContent) || usual;

function build(problem, left = 45) {
  const box = problem.closest('.problemindexholder') ?? problem, text = problem.innerText;
  const side = document.querySelector('#sidebar'), name = problem.querySelector('.title').textContent.trim();
  const tab = (label, on) => el('button', { className: 'lf-tab', textContent: label, onclick: () => show(label) });
  const tabs = [tab('Description'), tab('Submissions')], list = el('div', { className: 'lf-subs' }), statement = el('div', { className: 'lf-desc' }, box);
  const show = (label) => { tabs.forEach((t) => t.setAttribute('aria-pressed', t.textContent === label)); statement.hidden = label !== 'Description'; list.hidden = !statement.hidden; if (!list.hidden) submissions(list); };

  // Tags, rating and the tutorial are spoilers, so they stay folded.
  const topics = [...side?.querySelectorAll('.tag-box') ?? []].map((t) => t.textContent.trim()), tags = topics.map((textContent) => el('span', { className: 'lf-chip', textContent }));
  about = { round, index, name: name.replace(/^\w+\.\s*/, ''), url: location.origin + where[0], rating: Number(topics.find((t) => /^\*\d+$/.test(t))?.slice(1)) || null, tags: topics.filter((t) => !t.startsWith('*')) };
  if (!running()) { chrome.runtime.sendMessage({ sync: true }); missed().catch(() => {}); } // no answer: the next page tries again
  const links = [...side?.querySelectorAll('.sidebar-menu a[href*="/blog/entry/"]') ?? []].map((a) => el('a', { href: a.href, target: '_blank', textContent: a.textContent.trim() }));
  if (tags.length || links.length) statement.append(el('details', { className: 'lf-more' }, el('summary', { textContent: 'Tags, rating and tutorial (spoilers)' }), el('p', {}, ...tags), el('p', {}, ...links)));

  const letters = el('nav', { className: 'lf-letters' }), clock = document.querySelector('#sidebar .countdown');
  const bar = el('div', { className: 'lf-bar' }, el('a', { href: kind ? `${before}/${kind}/${round}` : '/problemset', textContent: kind ? '← Contest' : '← Problems' }), letters, ...(clock ? [clock] : []),
    el('button', { className: 'lf-off', textContent: 'Normal page', title: 'Back to the usual Codeforces page. The LeetForces icon brings this one back.', onclick: () => chrome.storage.local.set({ off: true }) }));
  frame = el('iframe', { src: IDE, title: 'Code editor', allow: 'clipboard-read; clipboard-write' });
  const right = el('div', { className: 'lf-right' }, frame), split = el('div', { className: 'lf-split', tabIndex: 0, role: 'separator', ariaLabel: 'Resize' });
  const pane = el('div', { className: 'lf-left' }, bar, el('div', { className: 'lf-tabs' }, ...tabs), statement, list), root = el('div', { id: 'lf' }, pane, split, right);
  document.body.append(root); show('Description');

  const size = (v) => root.style.setProperty('--left', `${left = Math.min(75, Math.max(20, v))}%`); size(left);
  split.onpointerdown = (e) => { split.setPointerCapture(e.pointerId); root.classList.add('lf-drag'); split.onpointermove = (m) => size(m.clientX / innerWidth * 100); };
  split.onlostpointercapture = () => { split.onpointermove = null; root.classList.remove('lf-drag'); chrome.storage.local.set({ left }); };
  split.onkeydown = (e) => { const d = { ArrowLeft: -2, ArrowRight: 2 }[e.key]; if (d) { size(left + d); chrome.storage.local.set({ left }); } };

  const ins = [...problem.querySelectorAll('.sample-test .input pre')], outs = [...problem.querySelectorAll('.sample-test .output pre')];
  const info = {
    id: `${round}${index}`, name, ms: limit(problem, 'time-limit', 2) * 1000, mb: limit(problem, 'memory-limit', 256),
    samples: ins.map((p, i) => ({ in: lines(p), want: outs[i] ? lines(outs[i]) : '' })),
    anyOrder: /\bany (?:of them|one of them|valid|correct|suitable|such|possible|order)|multiple (?:answers|solutions|possible)|several (?:answers|solutions)/i.test(text),
    anyCase: /(?:any|either|arbitrary) (?:case|register)|case.?insensitive/i.test(text), close: /(?:absolute|relative) (?:or \w+ )?error/i.test(text), interactive: /\binteractive problem\b|\bInteraction\b/.test(text),
    file: !problem.querySelector('.input-file.input-standard') && /\.\w+$/.test(problem.querySelector('.input-file')?.lastChild?.textContent.trim() ?? ''),
  };
  addEventListener('message', (e) => {
    if (e.source !== frame.contentWindow || e.origin !== new URL(IDE).origin) return;
    if (e.data.ready) tell({ info });
    if (e.data.submit) submit(e.data.submit, () => show('Submissions'));
  });
  addEventListener('keydown', (e) => { // the same keys work while you're reading
    const key = e.ctrlKey && (e.key === 'Enter' ? 'submit' : e.key === "'" && 'run'); if (key) { e.preventDefault(); tell({ press: key }); }
  });
  neighbours(letters);
}

// The contest's other problems, with the ones you've solved in green.
async function neighbours(nav) {
  const key = `lf:${before}${round}`, link = (i) => (kind ? `${before}/${kind}/${round}/problem/${i}` : `/problemset/problem/${round}/${i}`);
  let saved = JSON.parse(sessionStorage.getItem(key) ?? 'null');
  if (!saved || Date.now() - saved.at > 60e3) {
    const r = await fetch(`${before}/${kind ?? 'contest'}/${round}`).catch(() => null); if (!r?.ok) return;
    const rows = [...new DOMParser().parseFromString(await r.text(), 'text/html').querySelectorAll('table.problems tr')].filter((t) => t.querySelector('td.id a'));
    saved = { at: Date.now(), rows: rows.map((t) => [t.querySelector('td.id a').textContent.trim(), t.classList.contains('accepted-problem'), t.querySelector('td:nth-child(2) a')?.textContent.trim() ?? '']) };
    sessionStorage.setItem(key, JSON.stringify(saved));
  }
  nav.append(...saved.rows.map(([i, done, name]) => el('a', { href: link(i), textContent: i, title: name + (done ? ' (solved)' : ''), className: `${done ? 'lf-done' : ''} ${i === index ? 'lf-here' : ''}` })));
}

// --- Submitting: Codeforces' own submit page does the work, in a tab behind this one (submit.js). If it wants something from you, that tab comes forward.

const me = () => document.querySelector('.lang-chooser a[href^="/profile/"]')?.textContent.trim();
const link = (id) => `${location.origin}${before}/${kind ?? 'contest'}/${round}/submission/${id}`;
// Your submissions from a Codeforces page that lists them, newest first.
const rows = (d) => [...d.querySelectorAll('tr[data-submission-id]')].map((t) => {
  const cell = (c) => t.querySelector(c)?.textContent.replace(/\s+/g, ' ').trim() ?? '', v = t.querySelector('[submissionVerdict]'), code = v?.getAttribute('submissionVerdict') ?? '', wait = t.querySelector('[waiting]')?.getAttribute('waiting') === 'true' || !code;
  return { id: +t.dataset.submissionId, index: t.querySelector('a[href*="/problem/"]')?.pathname.split('/').pop(), wait, good: code === 'OK', text: code === 'OK' ? 'Accepted' : v?.textContent.replace(/\s+/g, ' ').trim() || 'In queue…', time: cell('.time-consumed-cell'), memory: cell('.memory-consumed-cell'), lang: t.children[4]?.textContent.trim(), when: cell('.format-time') };
}).filter((x) => x.index === index);
const ask = (path) => fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(8000) }); // in a busy contest an answer may never come
const mine = async () => {
  const r = await ask(`${before}/${kind ?? 'contest'}/${round}/my`), d = new DOMParser().parseFromString(await r.text(), 'text/html');
  if (!r.ok || !d.querySelector('.status-frame-datatable')) throw new Error(r.ok ? 'Codeforces showed a different page' : `Codeforces answered ${r.status}`);
  return rows(d);
};
let busy;

async function submit({ lang, code }, showList) {
  if (busy) return; busy = true;
  const say = (text, more) => tell({ verdict: { text, ...more } });
  try {
    if (!me()) return say('Log in to Codeforces first, then submit again.', { bad: true, link: `${location.origin}/enter?back=${encodeURIComponent(location.pathname)}` });
    say('Submitting…', { wait: true });
    const last = await mine().then((all) => all[0]?.id ?? 0, () => null); // null: couldn't tell
    const answer = new Promise((r) => { const hear = (m) => { if (m.note) say(m.note, { wait: true }); if (m.submitted) { chrome.runtime.onMessage.removeListener(hear); r(m.submitted); } }; chrome.runtime.onMessage.addListener(hear); });
    const tab = await chrome.runtime.sendMessage({ submit: { url: location.origin + (kind ? `${before}/${kind}/${round}/submit/${index}` : `/problemset/submit/${round}/${index}`), lang, code, round, index } });
    if (!tab) return say('Couldn’t open Codeforces’ submit page. Nothing was sent.', { bad: true });
    const slow = setTimeout(() => chrome.runtime.sendMessage({ look: tab }), 12e3), a = await answer; clearTimeout(slow);
    if (a.closed && !a.sent) return say('The tab was closed. Nothing was sent.', { bad: true }); // closed after sending: the verdict still comes, for example when a duplicate tab blocker did it
    if (a.error) return say(a.error, { bad: true });
    let id = a.id > last ? a.id : undefined;
    showList(); say('Sent. Waiting for the verdict…', { wait: true });
    for (let i = 0; i < 200; i++) { // about 10 minutes
      const all = await mine().catch(() => []), s = id ? all.find((x) => x.id === id) : last === null ? null : all.find((x) => x.id > last); // never an older one
      if (s && !s.wait) { sessionStorage.removeItem(`lf:${before}${round}`); submissions(document.querySelector('.lf-subs')); say(s.text, { good: s.good, bad: !s.good, more: `${s.time} · ${s.memory}`, link: link(s.id) }); return s.good && save(lang, code); }
      if (s) { id = s.id; say(`Judging… ${s.text}`, { wait: true }); }
      else if (i > 10) return say(a.closed ? 'The tab was closed early, so check here if your code was sent.' : 'Sent, but the verdict isn’t showing up here.', { link: `${location.origin}${before}/${kind ?? 'contest'}/${round}/my` });
      await sleep(2500);
    }
    say('Still judging. See Submissions.');
  } catch (e) { say(`Submitting didn’t work: ${e.message}. Check Submissions before trying again.`, { bad: true }); } finally { busy = false; }
}

// Is the contest still on? Then your code waits on this laptop, whatever you make of the repo later.
const running = () => { const phase = document.querySelector('.contest-state-phase')?.textContent; return !!phase && !/finish|законч/i.test(phase); };
async function save(lang, code) {
  const hold = running(), saved = (text, url) => tell({ saved: { text, url } }); saved('Saving to GitHub…');
  const r = await chrome.runtime.sendMessage({ save: { ...about, lang, code }, hold });
  saved(r.error ? `Not saved to GitHub: ${r.error}` : r.pushed ? 'Saved to GitHub' : hold ? 'Saved on this laptop. It goes to GitHub after the contest.' : 'Saved on this laptop. GitHub couldn’t be reached, so it goes there later.', r.pushed ? r.url : undefined);
}

// Accepted code of the last 30 days that isn't saved yet: sent from the normal page, or this page was closed before the verdict.
async function missed() {
  const { caught = 0 } = await chrome.storage.local.get('caught'); if (!me() || Date.now() - caught < 3e5) return;
  const { have } = await chrome.runtime.sendMessage({ have: true }); if (!have) return;
  const { result } = await (await ask(`/api/user.status?handle=${encodeURIComponent(me())}&from=1&count=100`)).json();
  for (const { id, verdict, creationTimeSeconds: at, programmingLanguage, author, problem: p } of result) {
    const lang = /C\+\+/.test(programmingLanguage) ? 'cpp20' : /Py/.test(programmingLanguage) ? 'py' : '', ext = lang.slice(0, 3), age = Date.now() / 1000 - at, saved = have[`${p.contestId}${p.index}`] ??= [];
    if (verdict !== 'OK' || !p.contestId || !lang || saved.includes(ext) || age > 30 * 86400 || (author?.participantType === 'CONTESTANT' && age < 3 * 3600)) continue; // that contest may still be on
    const place = `/${p.contestId < 1e5 ? 'contest' : 'gym'}/${p.contestId}`, d = new DOMParser().parseFromString(await (await ask(`${place}/submission/${id}`)).text(), 'text/html'), code = d.querySelector('#program-source-text')?.textContent.replaceAll('\r\n', '\n');
    if (code) { await chrome.runtime.sendMessage({ save: { round: `${p.contestId}`, index: p.index, name: p.name, url: `${location.origin}${place}/problem/${p.index}`, lang, code, rating: p.rating ?? null, tags: p.tags ?? [], solved: new Date(at * 1000).toLocaleDateString('sv') } }); saved.push(ext); }
    await sleep(1000);
  }
  await chrome.storage.local.set({ caught: Date.now() });
}

async function submissions(list) {
  if (!me()) return list.replaceChildren(el('p', { textContent: 'Log in to Codeforces to see your submissions.' }));
  if (!list.childElementCount) list.append(el('p', { textContent: 'Loading…' }));
  try {
    const all = await mine();
    list.replaceChildren(all.length ? el('table', {}, ...all.map((s) => el('tr', {}, el('td', {}, el('a', { href: link(s.id), target: '_blank', textContent: s.text, className: s.wait ? '' : s.good ? 'lf-good' : 'lf-bad' })), ...[s.time, s.memory, s.lang, s.when].map((textContent) => el('td', { textContent }))))) : el('p', { textContent: 'Nothing submitted for this problem yet.' }));
  } catch (e) { list.replaceChildren(el('p', { textContent: `Couldn’t load your submissions: ${e.message}` })); }
}
