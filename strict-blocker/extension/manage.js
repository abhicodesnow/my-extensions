const $ = (id) => document.getElementById(id);
const CHEERS = ["You did something good for yourself today.", "That took honesty. Be proud of it.", "Your time and your head are yours again.", "Future you says thanks."];
let state = {};
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const days = () => Math.floor((Date.now() - (state.adultSince ?? Date.now())) / 86400000);

function draw() {
  $('adult').checked = !!state.adult;
  $('proud').hidden = !state.adult;
  $('cheer').textContent ||= pick(CHEERS);
  $('days').textContent = days() ? `${days()} ${days() === 1 ? 'day' : 'days'} and counting. Keep going.` : 'Day one. This is how it starts.';
  $('list').replaceChildren(...(state.blocked ?? []).map((entry) => {
    const li = document.createElement('li'), name = document.createElement('span'), x = document.createElement('button');
    name.textContent = name.title = entry; x.textContent = '×'; x.setAttribute('aria-label', `Unblock ${entry}`); x.onclick = () => unblock(entry);
    li.append(name, x); return li;
  }));
  const looped = state.redirect && reasonFor(state, state.redirect);
  $('where').textContent = looped ? 'This site is blocked too, so you\'ll see a short message instead.' : state.redirect ? `Blocked pages open ${state.redirect}` : 'Leave it empty to see a short message instead.';
}

// Asks one question at a time. Resolves to true only if every one is answered with "continue"; Esc and "keep" stop it.
async function sure(questions) {
  for (const { title, text, keep, go, wait = 0 } of questions) {
    $('askTitle').textContent = title; $('askText').textContent = text; $('keep').textContent = keep;
    const ready = Date.now() + wait * 1000;
    const tick = () => { const s = Math.ceil((ready - Date.now()) / 1000); $('continue').disabled = s > 0; $('continue').textContent = s > 0 ? `${go} (${s})` : go; };
    tick();
    const timer = setInterval(tick, 200);
    if (!$('ask').open) $('ask').showModal();
    $('keep').focus();
    const yes = await new Promise((done) => { $('keep').onclick = () => done(false); $('continue').onclick = () => done(true); $('ask').oncancel = (e) => { e.preventDefault(); done(false); }; });
    clearInterval(timer);
    if (!yes) { $('ask').close(); return false; }
  }
  $('ask').close();
  return true;
}

const turnOn = async () => {
  $('cheer').textContent = pick(CHEERS);
  await chrome.storage.local.set({ adult: true, adultSince: Date.now() });
  $('proud').classList.remove('new'); void $('proud').offsetWidth; $('proud').classList.add('new');
};
$('adult').onclick = async (e) => {
  e.preventDefault(); // the switch moves when it's really changed
  if (!state.adult) return turnOn();
  const n = days(), kept = n ? `You've kept this on for ${n} ${n === 1 ? 'day' : 'days'}. Turning it off sets that back to zero.` : 'You turned this on less than a day ago, and you meant it.';
  if (await sure([
    { title: 'Are you sure you want to do this?', text: 'You turned this on for a reason. Has that reason changed, or is it just this moment?', keep: 'Keep it on', go: 'Continue' },
    { title: 'Think about how you\'ll feel afterwards', text: `${kept} An urge gets weaker if you wait it out. Stand up, drink some water, and see if you still want this in ten minutes.`, keep: 'I\'ll wait it out', go: 'Continue' },
    { title: 'Last question: who is deciding this?', text: 'You, or the urge? If it\'s really you, the button will still be here in 30 seconds.', keep: 'Keep me protected', go: 'Turn it off', wait: 30 },
  ])) await chrome.storage.local.set({ adult: false, adultSince: null });
};

async function unblock(entry) {
  if (await sure([{ title: `Unblock “${entry}”?`, text: 'You blocked it on a clearer day. Give it ten seconds before you decide.', keep: 'Keep it blocked', go: 'Unblock', wait: 10 }])) {
    await chrome.storage.local.set({ blocked: state.blocked.filter((e) => e !== entry) });
  }
}
$('add').onsubmit = async (e) => {
  e.preventDefault();
  const entry = cleanEntry($('entry').value);
  $('badEntry').hidden = !!entry;
  if (!entry) return;
  $('entry').value = '';
  await chrome.storage.local.set({ blocked: [...new Set([...(state.blocked ?? []), entry])] });
  // "porn" on the list means all of it, not just pages with that word.
  if (!state.adult && (isSite(entry) ? isAdult({ host: entry.split('/')[0], path: '' }) : adultWords(entry).strong || adultWords(entry).weak)) { await turnOn(); $('note').textContent = `“${entry}” is blocked, and adult protection is now on too.`; }
};
$('go').onsubmit = async (e) => {
  e.preventDefault();
  const typed = $('redirect').value.trim(), url = typed && cleanRedirect(typed);
  $('badGo').textContent = typed && !url ? 'That doesn\'t look like a website. Try something like leetcode.com' : url && reasonFor(state, url) ? 'That site is on your block list. Pick another one.' : '';
  $('badGo').hidden = !$('badGo').textContent;
  if ($('badGo').hidden) await chrome.storage.local.set({ redirect: url });
};
chrome.storage.onChanged.addListener((c) => { for (const k in c) state[k] = c[k].newValue; draw(); });
chrome.storage.local.get().then((s) => { state = s; $('redirect').value = s.redirect ?? ''; draw(); });
