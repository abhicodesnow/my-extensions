// Runs the extension in a real browser. Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave)
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';

const site = createServer((q, r) => {
  if (q.url === '/go') { r.writeHead(302, { location: '/a' }); return r.end(); }
  r.setHeader('content-type', 'text/html');
  r.end(`<!doctype html><title>${q.method} ${q.url}</title><form method=post action=/a target=_blank><button>send</button></form>
    ${['/a', '/a?x=1', '/a#part', '/b', '/go'].map((u) => `<a href="${u}" target=_blank id="${u}">${u}</a>`).join(' ')}`);
}).listen(0);
const base = `http://localhost:${site.address().port}`;
const profile = mkdtempSync(`${tmpdir()}/dup-`);
const launch = async (...args) => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, userDataDir: profile, args, enableExtensions: [`${import.meta.dirname}/../extension`] });
  const worker = await (await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('background.js'))).worker();
  return { browser, worker };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let { browser, worker } = await launch();
const api = async (fn, ...a) => { const got = await worker.evaluate(fn, ...a); await sleep(700); return got; };
const open = async () => (await worker.evaluate(() => chrome.tabs.query({}))).filter((t) => t.url.startsWith(base)).map((t) => (t.active ? '*' : '') + t.url.slice(base.length)).sort().join(' ');
const create = (path, more = {}) => api((p) => chrome.tabs.create(p).then((t) => t.id), { url: base + path, ...more });
const home = await browser.newPage(); await home.goto(`${base}/home`);
const click = async (sel) => { await home.bringToFront(); await home.$eval(sel, (e) => e.click()); await sleep(800); };
const closeRest = () => api(async (u) => { for (const t of await chrome.tabs.query({})) if (t.url !== u) await chrome.tabs.remove(t.id); }, `${base}/home`);
let passed = 0;
const check = async (name, fn) => { await fn(); await closeRest(); passed++; console.log('ok -', name); };

await check('a link to a page that is open goes to that tab', async () => {
  await click('[id="/a"]'); assert.equal(await open(), '*/a /home');
  await click('[id="/a"]'); assert.equal(await open(), '*/a /home');
  await click('[id="/go"]'); assert.equal(await open(), '*/a /home', 'also through a redirect');
});
await check('an address typed in an empty tab', async () => {
  await create('/a');
  for (const url of [undefined, 'about:blank']) {
    const id = await api((u) => chrome.tabs.create({ url: u }).then((t) => t.id), url);
    await api((t, u) => chrome.tabs.update(t, { url: u }), id, `${base}/a`); assert.equal(await open(), '*/a /home');
  }
  assert.equal((await api(() => chrome.storage.session.get(null).then(Object.keys))).length, 0, 'nothing left behind');
});
await check('an empty tab that waited until the browser put the extension to sleep', async () => {
  await create('/a'); await home.bringToFront();
  const tab = await browser.newPage(); await sleep(400);
  const find = (t) => t.type() === 'service_worker' && t.url().endsWith('background.js');
  await worker.close(); await sleep(800); assert.ok(!browser.targets().some(find), 'asleep');
  const woken = browser.waitForTarget(find);
  await tab.goto(`${base}/a`).catch(() => {}); // the tab is closed under it
  worker = await (await woken).worker(); await sleep(700);
  assert.equal(await open(), '*/a /home');
});
await check('different pages stay: other query, other #part', async () => {
  for (const id of ['/a', '/a?x=1', '/a#part', '/b']) await click(`[id="${id}"]`);
  assert.equal(await open(), '*/b /a /a#part /a?x=1 /home');
});
await check('never closes a tab that had a page in it', async () => {
  await create('/a'); const id = await create('/b');
  await api((t, u) => chrome.tabs.update(t, { url: u }), id, `${base}/a`); assert.equal(await open(), '*/a /a /home');
  await api((t) => chrome.tabs.reload(t), id); assert.equal(await open(), '*/a /a /home');
});
await check('leaves alone: sent forms, "Duplicate" from the tab menu, popup windows', async () => {
  const id = await create('/a');
  await click('button'); assert.equal(await open(), '*/a /a /home');
  await api((t) => chrome.tabs.duplicate(t), id); assert.equal(await open(), '*/a /a /a /home');
  await api((u) => chrome.windows.create({ url: u, type: 'popup' }), `${base}/a`); assert.equal((await open()).split(' ').length, 5);
});
await check('the same page opened twice at once leaves one', async () => {
  await api((u) => Promise.all([1, 2, 3].map(() => chrome.tabs.create({ url: u }))), `${base}/b`); assert.equal(await open(), '*/b /home');
});
await check('a page open in another window', async () => {
  const win = await api((u) => chrome.windows.create({ url: u }).then((w) => w.id), `${base}/a`);
  await home.bringToFront(); await click('[id="/a"]');
  const tabs = await api(() => chrome.tabs.query({}));
  assert.deepEqual(tabs.filter((t) => t.url === `${base}/a`).map((t) => t.windowId), [win]);
});
await check('the icon turns it off and on', async () => {
  const ext = [...(await browser.extensions()).values()].find((e) => e.name === 'Duplicate Tab Blocker');
  const press = async () => { await home.bringToFront(); await home.triggerExtensionAction(ext); await sleep(400); return worker.evaluate(() => chrome.action.getBadgeText({})); };
  await create('/a');
  assert.equal(await press(), 'off'); await create('/a'); assert.equal((await open()).split(' ').length, 3);
  assert.equal(await press(), ''); await create('/a'); assert.equal((await open()).split(' ').length, 3);
});
// Two tabs with the same page on purpose, then a restart that brings the old tabs back.
const twin = await create('/a'); await api((t) => chrome.tabs.duplicate(t), twin); await sleep(1500);
await browser.close();
({ browser, worker } = await launch('--restore-last-session')); await sleep(2500);
const back = await open();
assert.equal(back.replaceAll('*', ''), '/a /a /home', back); passed++; console.log('ok - tabs restored after a restart are all kept');
console.log(`${passed} checks passed`);
await browser.close(); site.close(); rmSync(profile, { recursive: true, force: true });
