const $ = (id) => document.getElementById(id);
const say = (text) => { $('status').textContent = text; };

// --- Private snippets: AES-GCM, key made from your passphrase. Only salt and ciphertext reach the disk.
const b64 = (bytes) => btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''));
const unb64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const aes = (raw) => crypto.subtle.importKey('raw', unb64(raw), 'AES-GCM', false, ['encrypt', 'decrypt']);

async function derive(pass, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: 600_000 }, base, 256)));
}
async function encrypt(raw, text) {
  const iv = random(12);
  return { iv: b64(iv), data: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aes(raw), new TextEncoder().encode(text)))) };
}
async function decrypt(raw, { iv, data }) {
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aes(raw), unb64(data)));
}

// The key if unlocked, otherwise asks for the passphrase. null if you cancel.
async function getKey() {
  let { key } = await session.get('key');
  key ??= await askPassphrase();
  if (key) {
    await session.set({ key });
    await chrome.alarms.create('lock', { delayInMinutes: 5 }); // counts from the last use
  }
  return key;
}

async function askPassphrase() {
  const { vault } = await local.get('vault');
  $('unlockTitle').textContent = vault ? 'Unlock private snippets' : 'Choose a passphrase';
  $('unlockHelp').textContent = vault ? 'Stays unlocked for 5 minutes.' : 'At least 8 characters. Nobody can recover it, so write it down somewhere safe.';
  $('unlockOk').textContent = vault ? 'Unlock' : 'Set passphrase';
  $('againRow').hidden = !!vault;
  $('forgot').hidden = !vault;
  $('forgot').textContent = 'I forgot it';
  $('pass').value = $('again').value = $('unlockError').textContent = '';
  $('unlock').showModal();
  $('pass').focus();
  return new Promise((done) => {
    const fail = (text) => { $('unlockOk').disabled = false; $('unlockError').textContent = text; $('pass').select(); };
    $('unlock').onclose = () => { $('pass').value = $('again').value = ''; done(null); };
    $('unlockOk').onclick = async () => {
      const pass = $('pass').value;
      if (!vault && pass.length < 8) return fail('Use at least 8 characters.');
      if (!vault && pass !== $('again').value) return fail('The two don\'t match.');
      $('unlockOk').disabled = true;
      const salt = vault?.salt ?? b64(random(16));
      const key = await derive(pass, salt);
      if (vault) {
        try { await decrypt(key, vault.check); } catch { return fail('Wrong passphrase.'); }
      } else await local.set({ vault: { salt, check: await encrypt(key, 'ok') } });
      $('unlockOk').disabled = false;
      done(key);
      $('unlock').close();
    };
  });
}
$('forgot').onclick = async () => {
  if ($('forgot').textContent === 'I forgot it') { $('forgot').textContent = 'Delete all private snippets and start again?'; return; }
  await update(local, 'pins', list => list.filter(p => !p.secret));
  await forgetUnusedPassphrase();
  $('unlock').close();
};
$('unlock').onkeydown = (e) => {
  if (e.key === 'Enter' && e.target.matches('input')) { e.preventDefault(); $('unlockOk').click(); }
};

async function reveal(pin) {
  if (!pin.secret) return pin.text;
  const key = await getKey();
  return key && decrypt(key, pin.secret);
}

// --- Using an item
async function toClipboard(text, message) {
  await navigator.clipboard.writeText(text);
  say(message);
}

// Follows the cursor through nested frames, so text only goes to the exact box you were in.
async function cursorFrame(tabId) {
  for (let frameId = 0; frameId !== null;) {
    const code = crypto.randomUUID();
    let listen;
    const inner = new Promise((found) => {
      listen = (m, sender) => { if (m.here === code && sender.tab?.id === tabId) found(sender.frameId); };
      chrome.runtime.onMessage.addListener(listen);
      setTimeout(found, 500, null);
    });
    const at = await chrome.tabs.sendMessage(tabId, { ask: code }, { frameId });
    if (!at.frame) return at.editable ? frameId : null;
    frameId = await inner;
    chrome.runtime.onMessage.removeListener(listen);
  }
  return null;
}

const activeTab = async () => (await chrome.tabs.query({ active: true, currentWindow: true }))[0];

async function insert(text) {
  const tab = await activeTab();
  try {
    const frameId = await cursorFrame(tab.id);
    if (frameId !== null && await chrome.tabs.sendMessage(tab.id, { insert: text }, { frameId })) return window.close();
  } catch { /* browser pages and tabs not refreshed since install have no helper script */ }
  await toClipboard(text, 'Copied. Click a text box and press Ctrl+V.');
}

async function use(item, how) {
  const text = typeof item === 'string' ? item : await reveal(item);
  if (text) await how(text);
}

// --- The lists
function button(text, label, onclick, className = 'small') {
  return Object.assign(document.createElement('button'), { textContent: text, ariaLabel: label, onclick, className });
}
function row(item, title, preview, ...extra) {
  const pick = button('', `Insert ${title ?? preview.slice(0, 80)}`, () => use(item, insert), 'pick');
  if (title) pick.append(Object.assign(document.createElement('b'), { textContent: title }));
  pick.append(Object.assign(document.createElement('span'), { textContent: preview }));
  const li = document.createElement('li');
  li.append(pick, button('Copy', `Copy ${title ?? 'this'}`, () => use(item, t => toClipboard(t, 'Copied.'))), ...extra);
  return li;
}

async function render() {
  const { pins = [], paused } = await local.get(['pins', 'paused']);
  const { history = [], skipped, key } = await session.get(['history', 'skipped', 'key']);
  const words = $('search').value.toLowerCase().split(/\s+/).filter(Boolean);
  const match = (text) => words.every(w => text.toLowerCase().includes(w));
  $('pins').replaceChildren(...pins.filter(p => match(`${p.label} ${p.text ?? ''}`)).map(p =>
    row(p, p.label, p.secret ? '•••••••• private' : p.text, button('Edit', `Edit ${p.label}`, () => edit(p)))));
  $('history').replaceChildren(...history.filter(match).map(t => row(t, null, t.trim(),
    button('Pin', 'Pin this', () => edit({ text: t })),
    button('✕', 'Remove this', () => update(session, 'history', list => list.filter(x => x !== t))))));
  $('noPins').hidden = pins.length > 0;
  $('noHistory').hidden = history.length > 0;
  $('clear').hidden = !history.length;
  $('lock').hidden = !key;
  $('saving').checked = !paused;
  if (words.length && !document.querySelector('li')) say('No matches.');
  else if (skipped) say(`Your last copy wasn't saved because ${skipped}.`);
  else say('');
}

// --- Adding and editing
let editing = null;
async function edit(pin) {
  const text = pin.secret ? await reveal(pin) : pin.text;
  if (pin.secret && text == null) return;
  editing = pin;
  $('editorTitle').textContent = pin.id ? 'Edit snippet' : 'New snippet';
  $('label').value = pin.label ?? '';
  $('text').value = text ?? '';
  $('private').checked = !!pin.secret;
  $('remove').hidden = !pin.id;
  $('remove').textContent = 'Delete';
  $('editor').returnValue = '';
  $('editor').showModal();
  $('label').focus();
}
$('editor').querySelector('form').onsubmit = async (e) => {
  if (e.submitter?.value !== 'save') return;
  e.preventDefault(); // stay open until it is really saved
  const pin = { id: editing.id ?? crypto.randomUUID(), label: $('label').value.trim() };
  if ($('private').checked) {
    const key = await getKey();
    if (!key) return;
    pin.secret = await encrypt(key, $('text').value);
  } else pin.text = $('text').value;
  await update(local, 'pins', list => editing.id ? list.map(p => p.id === pin.id ? pin : p) : [...list, pin]);
  if (pin.secret) await update(session, 'history', list => list.filter(t => t !== $('text').value));
  await forgetUnusedPassphrase();
  $('editor').close();
};
$('editor').onclose = () => { $('text').value = ''; $('search').focus(); };
$('remove').onclick = async () => {
  if ($('remove').textContent === 'Delete') { $('remove').textContent = 'Really delete?'; return; }
  await update(local, 'pins', list => list.filter(p => p.id !== editing.id));
  await forgetUnusedPassphrase();
  $('editor').close();
};
// With no private snippets left, the next one starts with a new passphrase.
async function forgetUnusedPassphrase() {
  const { pins = [] } = await local.get('pins');
  if (pins.some(p => p.secret)) return;
  await local.remove('vault');
  await session.remove('key');
}

// --- Controls
$('add').onclick = () => edit({});
$('clear').onclick = () => session.remove(['history', 'skipped']);
$('lock').onclick = () => session.remove('key');
$('saving').onchange = () => local.set({ paused: !$('saving').checked });
$('search').oninput = render;
document.querySelector('main').onkeydown = $('search').onkeydown = (e) => {
  const picks = [...document.querySelectorAll('.pick')];
  const at = picks.indexOf(document.activeElement);
  if (e.key === 'ArrowDown') picks[at + 1]?.focus();
  else if (e.key === 'ArrowUp') (picks[at - 1] ?? $('search')).focus();
  else if (e.key === 'Enter' && e.target === $('search')) picks[0]?.click();
  else return;
  e.preventDefault();
};
chrome.storage.onChanged.addListener(render);
render();

(async () => { // the "on this site" switch
  const tab = await activeTab();
  const host = await chrome.tabs.sendMessage(tab.id, { host: true }, { frameId: 0 });
  if (!host) return;
  const { blocked = BLOCKED } = await local.get('blocked');
  $('host').textContent = host;
  $('site').checked = !inList(blocked, host);
  $('siteRow').hidden = false;
  $('site').onchange = async () => {
    const { blocked: now = BLOCKED } = await local.get('blocked');
    await local.set({ blocked: $('site').checked ? now.filter(d => !inList([d], host)) : [...now, host] });
  };
})().catch(() => { $('cannot').hidden = false; }); // browser pages and the extension store never allow it
