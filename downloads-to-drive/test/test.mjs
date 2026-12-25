// Runs the extension in real Chrome against a fake Google. Usage: npm i && npm test
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createServer as createHttps } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const dir = mkdtempSync(join(tmpdir(), 'd2d-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=fake', '-days', '1',
  '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem')], { stdio: 'ignore' });

// Fake accounts.google.com and www.googleapis.com.
const drive = { files: [], quotaFull: false, signIns: [] };
const google = createHttps({ key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')) }, async (q, r) => {
  const url = new URL(q.url, `https://${q.headers.host}`);
  const body = Buffer.concat(await Array.fromAsync(q));
  const json = (o, code = 200) => { r.writeHead(code, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (url.pathname === '/o/oauth2/v2/auth') {
    const p = url.searchParams;
    drive.signIns.push({ prompt: p.get('prompt'), hint: p.get('login_hint'), client: p.get('client_id'), scope: p.get('scope') });
    r.writeHead(302, { location: `${p.get('redirect_uri')}#access_token=tok${drive.signIns.length}&expires_in=3599&token_type=Bearer` });
    return r.end();
  }
  if (!/^Bearer tok\d+$/.test(q.headers.authorization || '')) return json({ error: { message: 'no token' } }, 401);
  if (url.pathname === '/drive/v3/about') return json({ user: { emailAddress: 'me@example.com' } });
  if (url.pathname === '/drive/v3/files' && q.method === 'POST') { drive.folder = JSON.parse(body); return json({ id: 'F1' }); }
  if (url.pathname === '/drive/v3/files/F1') return json({ trashed: false });
  if (url.pathname === '/upload/drive/v3/files' && q.method === 'POST') {
    if (drive.quotaFull) return json({ error: { message: 'The user\'s Drive storage quota has been exceeded.' } }, 403);
    const meta = JSON.parse(body);
    r.writeHead(200, { location: `https://www.googleapis.com/upload/drive/v3/files?upload_id=${encodeURIComponent(JSON.stringify(meta))}&fields=webViewLink` });
    return r.end();
  }
  if (url.pathname === '/upload/drive/v3/files' && q.method === 'PUT') {
    const n = drive.files.push({ ...JSON.parse(url.searchParams.get('upload_id')), sha: createHash('sha256').update(body).digest('hex'), token: q.headers.authorization });
    return json({ webViewLink: `https://drive.google.com/file/d/${n}/view` });
  }
  json({ error: { message: 'unknown ' + url.pathname } }, 404);
}).listen(0);

// An ordinary site to download from.
const bytes = randomBytes(300_000);
const sha = (b) => createHash('sha256').update(b).digest('hex');
let once = 0;
const site = createServer((q, r) => {
  if (q.url === '/members/plan.pdf') {
    if (!/session=yes/.test(q.headers.cookie || '')) { r.writeHead(403); return r.end('sign in first'); }
    r.writeHead(200, { 'content-disposition': 'attachment; filename="plan.pdf"' }); return r.end(bytes);
  }
  if (q.url === '/once.zip') { r.writeHead(200, { 'content-disposition': 'attachment; filename="once.zip"' }); return r.end(once++ ? 'expired' : bytes); }
  if (q.url.startsWith('/report')) { r.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${decodeURIComponent(q.url.slice(8))}"` }); return r.end(bytes); }
  r.writeHead(200, { 'content-type': 'text/html' });
  r.end('<!doctype html><title>site</title><a id=a>x</a>');
}).listen(0);
const base = `http://127.0.0.1:${site.address().port}`;

const port = google.address().port;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true,
  enableExtensions: [`${import.meta.dirname}/../extension`],
  args: [`--host-resolver-rules=MAP accounts.google.com:443 127.0.0.1:${port}, MAP www.googleapis.com:443 127.0.0.1:${port}`,
    '--ignore-certificate-errors'],
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const worker = await (await browser.waitForTarget((t) => t.type() === 'service_worker')).worker();
const id = new URL(worker.url()).host;
const downloads = join(dir, 'Downloads');
await (await browser.target().createCDPSession()).send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });

const popup = await browser.newPage();
await popup.goto(`chrome-extension://${id}/popup.html`);
const page = await browser.newPage();
await page.goto(base);
const download = (href, name) => page.evaluate((h, n) => { const a = document.getElementById('a'); a.href = h; if (n) a.download = n; else a.removeAttribute('download'); a.click(); }, href, name);
const uploads = () => worker.evaluate(() => chrome.storage.local.get('uploads').then(s => s.uploads ?? []));
const waitFor = async (what, fn) => { for (let i = 0; i < 100; i++) { const v = await fn(); if (v) return v; await sleep(100); } throw new Error('timed out: ' + what); };
const badge = () => worker.evaluate(() => chrome.action.getBadgeText({}));
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };

await check('popup shows the redirect URI to register and the toggle is off until connected', async () => {
  assert.equal(await popup.$eval('#redirect', e => e.textContent), `https://${id}.chromiumapp.org/`);
  assert.equal(await popup.$eval('#on', e => e.disabled), true);
});

await check('downloads are ignored before connecting', async () => {
  await download(`${base}/report/early.pdf`);
  await sleep(1500);
  assert.equal(drive.files.length, 0);
  assert.equal((await uploads()).length, 0);
});

await check('connect signs in with the pasted Client ID, picks an account, and turns on', async () => {
  await popup.bringToFront();
  await popup.type('#clientId', 'abc.apps.googleusercontent.com');
  await popup.click('#connect');
  await popup.waitForFunction(() => document.getElementById('email').textContent === 'me@example.com', { timeout: 10000 });
  assert.deepEqual(drive.signIns[0], { prompt: 'select_account', hint: null, client: 'abc.apps.googleusercontent.com', scope: 'https://www.googleapis.com/auth/drive.file' });
  assert.equal(await popup.$eval('#on', e => e.checked), true);
});

await check('a server download lands in Drive, byte for byte, in the folder', async () => {
  await page.bringToFront();
  await download(`${base}/report/${encodeURIComponent("Q3 report #1.pdf")}`);
  const [u] = await waitFor('upload', async () => (await uploads()).filter(u => u.status !== 'uploading').length && uploads());
  assert.equal(u.status, 'done', u.error);
  assert.equal(u.name, 'Q3 report #1.pdf');
  assert.equal(u.link, 'https://drive.google.com/file/d/1/view');
  assert.deepEqual(drive.folder, { name: 'Browser Downloads', mimeType: 'application/vnd.google-apps.folder' });
  assert.deepEqual({ ...drive.files[0], token: 0 }, { name: 'Q3 report #1.pdf', parents: ['F1'], sha: sha(bytes), token: 0 });
});

await check('a download that needs your login works, because your cookies go along', async () => {
  await page.evaluate(() => { document.cookie = 'session=yes'; });
  await download(`${base}/members/plan.pdf`);
  await waitFor('members upload', () => drive.files.length === 2);
  assert.deepEqual([drive.files[1].name, drive.files[1].sha], ['plan.pdf', sha(bytes)]);
});

await check('a data: link uploads too', async () => {
  await download('data:text/plain;base64,' + Buffer.from('hello ✓').toString('base64'), 'hello.txt');
  await waitFor('data upload', () => drive.files.length === 3);
  assert.deepEqual([drive.files[2].name, drive.files[2].sha], ['hello.txt', sha(Buffer.from('hello ✓'))]);
});

await check('a file the page made itself (blob:) uploads', async () => {
  await page.evaluate(() => { const a = document.getElementById('a'); a.href = URL.createObjectURL(new Blob(['made in the page'])); a.download = 'notes 100% #1 (é).txt'; a.click(); });
  const u = await waitFor('blob upload', async () => (await uploads()).find(u => u.name.startsWith('notes') && u.status !== 'uploading'));
  assert.equal(u.status, 'done', u.error);
  assert.deepEqual([drive.files[3].name, drive.files[3].sha], ['notes 100% #1 (é).txt', sha(Buffer.from('made in the page'))]);
});

await check('a link that works only once uploads, and is not opened a second time', async () => {
  await download(`${base}/once.zip`);
  const u = await waitFor('once upload', async () => (await uploads()).find(u => u.name === 'once.zip' && u.status !== 'uploading'));
  assert.equal(u.status, 'done', u.error);
  assert.deepEqual([drive.files[4].sha, once], [sha(bytes), 1]);
});

await check('if the file was deleted, Retry uses the link, but never uploads something else in its place', async () => {
  const retry = async (name) => { rmSync(join(downloads, name)); const { id } = (await uploads()).find(u => u.name === name); await popup.evaluate((id) => chrome.runtime.sendMessage({ retry: id }), id); await sleep(300); return waitFor('retry ' + name, async () => (await uploads()).find(u => u.name === name && u.status !== 'uploading')); };
  assert.equal((await retry('Q3 report #1.pdf')).status, 'done');
  assert.equal(drive.files.at(-1).sha, sha(bytes));
  const u = await retry('once.zip');
  assert.equal(u.status, 'failed');
  assert.match(u.error, /no longer in/);
  assert.equal(drive.files.length, 6);
});

await check('three downloads at once all upload into one folder', async () => {
  delete drive.folder;
  for (const n of ['a.pdf', 'b.pdf', 'c.pdf']) await download(`${base}/report/${n}`);
  await waitFor('three uploads', () => drive.files.length === 9);
  assert.equal(drive.folder, undefined, 'no new folder');
  assert.deepEqual(drive.files.slice(6).map(f => f.name).sort(), ['a.pdf', 'b.pdf', 'c.pdf']);
});

await check('an expired token renews silently for the same account', async () => {
  await worker.evaluate(() => chrome.storage.session.get('auth').then(({ auth }) => chrome.storage.session.set({ auth: { ...auth, expires: 0 } })));
  await download(`${base}/report/later.pdf`);
  await waitFor('upload after renew', () => drive.files.length === 10);
  assert.deepEqual(drive.signIns.at(-1).prompt + ' ' + drive.signIns.at(-1).hint, 'none me@example.com');
  assert.equal(drive.files[9].token, `Bearer tok${drive.signIns.length}`);
});

await check('a Drive error shows in the list with a red badge, and Retry works', async () => {
  drive.quotaFull = true;
  await download(`${base}/report/big.pdf`);
  const u = await waitFor('failure', async () => (await uploads()).find(u => u.name === 'big.pdf' && u.status === 'failed'));
  assert.match(u.error, /storage quota has been exceeded/);
  assert.equal(await badge(), '!');
  await popup.bringToFront();
  await popup.reload();
  await popup.waitForSelector('li button');
  assert.equal(await badge(), '', 'opening the popup clears the badge');
  drive.quotaFull = false;
  await popup.click('li:first-child button');
  await waitFor('retry', async () => (await uploads()).find(u => u.name === 'big.pdf')?.status === 'done');
  assert.equal(drive.files.at(-1).name, 'big.pdf');
});

await check('turning it off stops uploads', async () => {
  await popup.click('#on');
  const before = drive.files.length;
  await page.bringToFront();
  await download(`${base}/report/private.pdf`);
  await sleep(1500);
  assert.equal(drive.files.length, before);
});

await check('disconnect forgets the account', async () => {
  await popup.bringToFront();
  await popup.click('#disconnect');
  await popup.waitForSelector('#setup:not([hidden])');
  assert.deepEqual(await worker.evaluate(() => chrome.storage.session.get('auth')), {});
  assert.equal(await popup.$eval('#on', e => e.disabled && !e.checked), true);
});

await check('without access to files, it still works from links, and says what to turn on for the rest', async () => {
  const settings = await browser.newPage();
  await settings.goto('chrome://extensions');
  await settings.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true })); // or it stays off after the reload
  await settings.evaluate((id) => chrome.developerPrivate.updateExtensionConfiguration({ extensionId: id, fileAccess: false }), id);
  await sleep(1000); // this reloads the extension
  const p = await browser.newPage();
  await p.goto(`chrome-extension://${id}/popup.html`);
  assert.equal(await p.$eval('#files', e => e.hidden), false);
  await p.evaluate(() => chrome.storage.local.set({ clientId: 'abc.apps.googleusercontent.com', email: 'me@example.com', on: true }));
  const list = () => p.evaluate(() => chrome.storage.local.get('uploads').then(s => s.uploads ?? []));
  await page.bringToFront();
  await download(`${base}/report/linked.pdf`);
  await waitFor('link upload', async () => (await list()).find(u => u.name === 'linked.pdf')?.status === 'done');
  await page.evaluate(() => { const a = document.getElementById('a'); a.href = URL.createObjectURL(new Blob(['x'])); a.download = 'made.txt'; a.click(); });
  const u = await waitFor('blob failure', async () => (await list()).find(u => u.name === 'made.txt' && u.status === 'failed'));
  assert.match(u.error, /Allow access to file URLs/);
});

if (process.env.SHOTS) { await popup.setViewport({ width: 330, height: 560 }); await popup.click('#on'); await sleep(300); await popup.screenshot({ path: `${process.env.SHOTS}/popup.png` }); }
console.log(`\n${passed} checks passed`);
await browser.close(); google.close(); site.close();
