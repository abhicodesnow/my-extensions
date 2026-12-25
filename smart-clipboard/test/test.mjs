// Runs the extension in real Chrome, using its real popup. Usage: npm i && npm test
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';

// The two halves don't depend on each other, so they run side by side, each in its own browser.
const part = process.argv[2];
if (!part) {
  const codes = await Promise.all(['copying', 'popup'].map((name) => new Promise((done) => {
    spawn(process.execPath, [import.meta.filename, name], { stdio: 'inherit' }).on('close', done);
  })));
  process.exit(codes.every((c) => c === 0) ? 0 : 1);
}

const site = createServer((q, r) => {
  r.setHeader('content-type', 'text/html');
  if (q.url === '/frame') return r.end('<!doctype html><textarea id=inner></textarea><p id=fp>copied inside a frame</p>');
  r.setHeader('content-security-policy', "script-src 'nonce-a'; require-trusted-types-for 'script'"); // strict, like AI chat sites
  r.end(`<!doctype html><title>t</title><p id=p>Hello from the page</p><p id=q>Second thing</p><p id=swap>swap me</p>
    <button id=b>Copy</button><button id=b2>Copy item</button>
    <input id=plain><input id=pw type=password value=hunter2hunter2><input id=shown name=password value=shownpassword>
    <textarea id=ta></textarea><div id=ce contenteditable>start </div><iframe src="http://127.0.0.1:${q.socket.localPort}/frame"></iframe>
    <script nonce=a>
      b.onclick=()=>navigator.clipboard.writeText(window.say||'from a copy button');
      b2.onclick=()=>navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob(['from a clipboard item'],{type:'text/plain'})})]);
      swap.addEventListener('copy',e=>{e.preventDefault();e.clipboardData.setData('text/plain','swapped by page')});
    </script>`);
}).listen(0);
const base = `http://localhost:${site.address().port}/`;
const profile = mkdtempSync(join(tmpdir(), 'clip-'));
const launch = () => puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, userDataDir: profile,
  enableExtensions: [`${import.meta.dirname}/../extension`],
});
let browser = await launch();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getWorker = async () => (await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('background.js'))).worker();
let worker = await getWorker();
const until = async (what, fn) => { for (let i = 0; i < 60; i++) { const v = await fn(); if (v) return v; await sleep(50); } throw new Error('timed out: ' + what); };
const history = () => worker.evaluate(async () => (await chrome.storage.session.get('history')).history ?? []);
const skipped = () => worker.evaluate(async () => (await chrome.storage.session.get('skipped')).skipped);
const pins = () => worker.evaluate(async () => (await chrome.storage.local.get('pins')).pins ?? []);
const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
let page = await browser.newPage();
await browser.defaultBrowserContext().overridePermissions(new URL(base).origin, ['clipboard-read', 'clipboard-sanitized-write']);
await page.goto(base);

const press = async (key, command) => { await page.keyboard.down('Control'); await page.keyboard.press(key, { commands: [command] }); await page.keyboard.up('Control'); };
const copyText = async (selector, frame = page) => {
  await frame.evaluate((s) => { const el = document.querySelector(s); if (el.select) { el.focus(); el.select(); } else { document.activeElement.blur(); getSelection().selectAllChildren(el); } }, selector);
  await press('KeyC', 'Copy');
};
const openPopup = async () => {
  const [ext] = [...(await browser.extensions()).values()].filter((e) => e.name === 'Smart Clipboard');
  const wait = browser.waitForTarget((t) => t.url().endsWith('/popup.html'));
  await page.triggerExtensionAction(ext);
  const popup = await (await wait).asPage();
  await popup.waitForFunction(() => document.querySelector('#saving').checked || document.querySelector('#host').textContent);
  await sleep(150);
  return popup;
};
const closePopup = async (popup) => { if (!popup.isClosed()) await popup.evaluate(() => window.close()).catch(() => {}); await sleep(150); };
const type = (popup, id, text) => popup.$eval(id, (el, t) => { el.value = t; el.dispatchEvent(new Event('input')); }, text);
const click = (popup, id) => popup.$eval(id, (el) => el.click());
const clickIn = async (popup, label) => (await popup.waitForSelector(`button[aria-label="${label}"]`)).evaluate((el) => el.click());
const status = (popup) => popup.$eval('#status', (e) => e.textContent);
const shot = async (popup, name) => { if (process.env.SHOTS) await popup.screenshot({ path: `${process.env.SHOTS}/${name}.png` }); };
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };

if (part === 'copying') {
await check('Ctrl+C, text the page swaps in, a frame, and both kinds of Copy button are all saved', async () => {
  await copyText('#p'); await until('p', async () => (await history())[0] === 'Hello from the page');
  await copyText('#swap'); await until('swap', async () => (await history())[0] === 'swapped by page');
  await page.click('#b'); await until('button', async () => (await history())[0] === 'from a copy button');
  await page.click('#b2'); await until('item', async () => (await history())[0] === 'from a clipboard item');
  const frame = page.frames().find((f) => f.url().endsWith('/frame'));
  await frame.click('#fp'); await frame.evaluate(() => getSelection().selectAllChildren(document.querySelector('#fp')));
  await press('KeyC', 'Copy'); await until('frame', async () => (await history())[0] === 'copied inside a frame');
  await page.click('#plain'); await page.keyboard.type('typed in a box'); await copyText('#plain');
  await until('input', async () => (await history())[0] === 'typed in a box');
});

await check('a tab that was open before the install works without a refresh, even after a reload', async () => {
  const other = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, enableExtensions: true });
  const tab = await other.newPage(); await tab.goto(base);
  for (const round of ['install', 'reload']) {
    await other.installExtension(`${import.meta.dirname}/../extension`);
    await sleep(700);
    const sw = await (await other.waitForTarget((t) => t.type() === 'service_worker')).worker();
    const saved = () => sw.evaluate(async () => (await chrome.storage.session.get('history')).history ?? []);
    await tab.evaluate(() => getSelection().selectAllChildren(document.querySelector('#p')));
    await tab.keyboard.down('Control'); await tab.keyboard.press('KeyC', { commands: ['Copy'] }); await tab.keyboard.up('Control');
    await until(round + ' Ctrl+C', async () => (await saved())[0] === 'Hello from the page');
    await tab.click('#b'); await until(round + ' button', async () => (await saved())[0] === 'from a copy button');
    await sw.evaluate(() => chrome.storage.session.clear());
  }
  await other.close();
});

await check('copying the same thing again moves it up instead of repeating it', async () => {
  await copyText('#p');
  await until('moved', async () => (await history())[0] === 'Hello from the page');
  assert.equal((await history()).filter((t) => t === 'Hello from the page').length, 1);
});

await check('passwords, cards and access keys are not saved, and ordinary text is', async () => {
  const before = await history();
  await copyText('#shown');
  await until('password field', skipped);
  const say = async (t) => { await page.evaluate((t) => { window.say = t; }, t); await page.click('#b'); await sleep(120); };
  for (const t of ['4111 1111 1111 1111', 'Pay with 4539 8210 4417 605 today', 'Tr0ub4dor&3xyz', 'ghp_' + 'a1B2'.repeat(9), 'key: sk-proj-abcdefghijklmnop123', '-----BEGIN RSA PRIVATE KEY-----\nabc', 'x'.repeat(50_001)]) {
    await say(t);
    assert.deepEqual(await history(), before, t.slice(0, 40));
    assert.ok(await skipped());
  }
  for (const t of ['https://example.com/Path1?a=1&B=2#x', 'Someone.1@Example.com', '9876543210', 'const A1 = b && c;']) {
    await say(t); assert.equal((await history())[0], t);
  }
  assert.equal(await skipped(), undefined);
});

await check('web pages cannot add to the history without a click, or read storage', async () => {
  const fresh = await browser.newPage(); await fresh.goto(base);
  const before = await history();
  const cdp = await fresh.createCDPSession(); const worlds = [];
  // page.evaluate() counts as a click, so run this without one.
  const { result: active } = await cdp.send('Runtime.evaluate', { userGesture: false, returnByValue: true,
    expression: `window.dispatchEvent(new CustomEvent('smart-clipboard-copy', { detail: 'forged' })); navigator.userActivation.isActive` });
  assert.equal(active.value, false);
  await sleep(200); assert.deepEqual(await history(), before);
  cdp.on('Runtime.executionContextCreated', (e) => worlds.push(e.context)); await cdp.send('Runtime.enable');
  const id = worlds.find((w) => w.name === 'Smart Clipboard').id;
  for (const area of ['local', 'session']) {
    const { result } = await cdp.send('Runtime.evaluate', { contextId: id, awaitPromise: true, returnByValue: true,
      expression: `(async()=>{try{await chrome.storage.${area}.get();return 'read'}catch{return 'denied'}})()` });
    assert.equal(result.value, 'denied', area);
  }
  await fresh.close(); await page.bringToFront();
});

await check('keeps the last 50', async () => {
  for (let i = 0; i < 55; i++) { await page.evaluate((i) => { window.say = 'item ' + i; }, i); await page.click('#b'); await sleep(15); }
  await until('55', async () => (await history())[0] === 'item 54');
  assert.equal((await history()).length, 50);
});
} else {
await check('popup: add a snippet, search, Enter types it where the cursor was', async () => {
  let popup = await openPopup();
  for (const [l, t] of [['Home address', '12 Sample Street\nSampletown'], ['Portfolio', 'https://example.com/PINNED_ON_DISK']]) {
    await click(popup, '#add'); await type(popup, '#label', l); await type(popup, '#text', t); await click(popup, '#editor [value=save]');
    await until(l, async () => (await pins()).some((p) => p.label === l));
  }
  await shot(popup, 'list'); await closePopup(popup);
  for (const [box, read] of [['#ta', (e) => e.value], ['#ce', (e) => e.innerText]]) {
    await page.click(box); popup = await openPopup();
    await popup.keyboard.type('home samp'); await sleep(100); await popup.keyboard.press('Enter');
    await until('insert ' + box, async () => /12 Sample Street\n+Sampletown/.test(await page.$eval(box, read)));
    await until('popup closed', () => popup.isClosed());
  }
  const frame = page.frames().find((f) => f.url().endsWith('/frame'));
  await frame.click('#inner'); popup = await openPopup(); await popup.keyboard.type('portf'); await sleep(100);
  await popup.keyboard.press('ArrowDown'); await popup.keyboard.press('Enter');
  await until('frame insert', async () => (await frame.$eval('#inner', (e) => e.value)) === 'https://example.com/PINNED_ON_DISK');
  await closePopup(popup);
});

await check('with no text box active it copies instead, and says so', async () => {
  await page.evaluate(() => document.activeElement.blur());
  const popup = await openPopup(); await clickIn(popup, 'Insert Portfolio');
  await until('message', async () => /Ctrl\+V/.test(await status(popup)));
  await closePopup(popup);
  assert.equal(await clipboard(), 'https://example.com/PINNED_ON_DISK');
});

await check('private snippet: encrypted, needs the passphrase, then types into the page', async () => {
  let popup = await openPopup();
  await click(popup, '#add'); await type(popup, '#label', 'Bank'); await type(popup, '#text', 'ACCT_TOPSECRET_998877');
  await click(popup, '#private'); await click(popup, '#editor [value=save]');
  await popup.waitForSelector('#unlock[open]'); await shot(popup, 'passphrase');
  await type(popup, '#pass', 'short'); await click(popup, '#unlockOk');
  assert.match(await popup.$eval('#unlockError', (e) => e.textContent), /8 characters/);
  await type(popup, '#pass', 'correct horse'); await type(popup, '#again', 'correct horse'); await click(popup, '#unlockOk');
  await until('saved', async () => (await pins()).some((p) => p.label === 'Bank'));
  assert.ok(!JSON.stringify(await worker.evaluate(() => chrome.storage.local.get())).includes('TOPSECRET'));
  assert.ok(!(await popup.$eval('main', (e) => e.textContent)).includes('TOPSECRET'));
  await until('lock button', () => popup.$eval('#lock', (e) => !e.hidden)); await click(popup, '#lock'); await closePopup(popup);
  await page.$eval('#ta', (e) => { e.value = ''; }); await page.click('#ta');
  popup = await openPopup(); await clickIn(popup, 'Insert Bank'); await popup.waitForSelector('#unlock[open]');
  await type(popup, '#pass', 'wrong horse!'); await click(popup, '#unlockOk');
  await until('wrong', async () => /Wrong/.test(await popup.$eval('#unlockError', (e) => e.textContent)));
  assert.equal(await page.$eval('#ta', (e) => e.value), '');
  await type(popup, '#pass', 'correct horse'); await popup.focus('#pass'); await popup.keyboard.press('Enter');
  await until('typed', async () => (await page.$eval('#ta', (e) => e.value)) === 'ACCT_TOPSECRET_998877');
  assert.ok(!(await history()).some((t) => t.includes('TOPSECRET')));
  const alarm = await worker.evaluate(() => chrome.alarms.get('lock'));
  assert.ok(alarm.scheduledTime - Date.now() < 5 * 60_000 + 1000);
  await worker.evaluate(() => chrome.alarms.create('lock', { when: Date.now() + 50 }));
  await until('auto-lock', async () => !(await worker.evaluate(() => chrome.storage.session.get('key'))).key);
});

await check('pause and per-site switch stop saving', async () => {
  const before = (await history())[0];
  for (const box of ['#saving', '#site']) {
    let popup = await openPopup(); await click(popup, box); await sleep(100); await closePopup(popup);
    await copyText('#q'); await sleep(250); assert.equal((await history())[0], before, box);
    popup = await openPopup(); await click(popup, box); await sleep(100); await closePopup(popup);
  }
  await copyText('#q'); await until('back on', async () => (await history())[0] === 'Second thing');
});

await check('the extension cannot reach the network', async () => {
  const popup = await openPopup();
  const go = (u) => fetch(u, { mode: 'no-cors' }).then(() => 'sent', () => 'blocked');
  assert.equal(await popup.evaluate(go, base), 'blocked');
  assert.equal(await worker.evaluate(go, base), 'blocked');
  await closePopup(popup);
});

await check('after closing the browser: history is gone, snippets stay, no secret is on disk', async () => {
  await page.evaluate(() => { window.say = 'HISTORY_MARKER_5551'; }); await page.click('#b');
  await until('marker', async () => (await history())[0] === 'HISTORY_MARKER_5551');
  await browser.close();
  const files = readdirSync(profile, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));
  const holding = (text) => files.filter((f) => { const b = readFileSync(f); return b.includes(text) || b.includes(Buffer.from(text, 'utf16le')); });
  assert.ok(holding('PINNED_ON_DISK').some((f) => f.includes('Extension Settings')), 'the search itself works');
  for (const t of ['HISTORY_MARKER_5551', 'correct horse']) assert.deepEqual(holding(t), [], t);
  // Chrome's own "restore tabs" file remembers what is in a page's text boxes, however it got there.
  assert.deepEqual(holding('ACCT_TOPSECRET_998877').filter((f) => !f.includes('/Sessions/')), []);
  browser = await launch(); worker = await getWorker(); page = await browser.newPage(); await page.goto(base);
  assert.deepEqual(await history(), []);
  assert.deepEqual((await pins()).map((p) => p.label), ['Home address', 'Portfolio', 'Bank']);
});

await check('forgotten passphrase removes only private snippets', async () => {
  const popup = await openPopup(); await clickIn(popup, 'Edit Bank'); await popup.waitForSelector('#unlock[open]');
  await click(popup, '#forgot'); await click(popup, '#forgot');
  await until('gone', async () => (await pins()).length === 2);
  await until('vault gone', async () => !(await worker.evaluate(() => chrome.storage.local.get('vault'))).vault);
  await clickIn(popup, 'Edit Portfolio'); await popup.waitForSelector('#editor[open]'); await shot(popup, 'editor');
  await type(popup, '#label', 'My site'); await click(popup, '#editor [value=save]');
  await until('renamed', async () => (await pins())[1].label === 'My site');
  await clickIn(popup, 'Edit My site'); await popup.waitForSelector('#editor[open]'); await click(popup, '#remove'); await click(popup, '#remove');
  await until('deleted', async () => (await pins()).length === 1);
  await closePopup(popup);
});
}

console.log(`${part}: ${passed} checks passed`);
await browser.close(); site.close(); rmSync(profile, { recursive: true, force: true });
