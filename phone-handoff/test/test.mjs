// Opens the real popup, takes a picture of it and reads the code with a separate QR reader.
// Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave, SCALE=1.25 for a scaled screen)
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import puppeteer from 'puppeteer-core';

const site = createServer((q, r) => {
  r.setHeader('content-type', 'text/html; charset=utf-8');
  r.end(`<!doctype html><title>t</title><p id=plain>Meet at 5 pm, gate 3</p><p id=hindi>नमस्ते दुनिया 👋 café</p><p id=www>www.example.com/menu</p>
    <p>Read <a id=link href="https://example.org/long/path?id=42">this article</a> today</p><p id=local>http://localhost:3000/app</p>
    <input id=box value="in a text box"><input id=pw type=password value=secret123><p id=long>${'abcdefghi '.repeat(99)}</p><p id=huge>${'abcdefghi '.repeat(200)}</p>
    ${q.url === '/frame' ? '' : '<iframe src="/frame"></iframe>'}`);
}).listen(0);
const port = site.address().port;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, defaultViewport: null, enableExtensions: [`${import.meta.dirname}/../extension`],
  args: [`--force-device-scale-factor=${process.env.SCALE ?? 1}`, '--window-size=1500,840', `--screen-info={1920x1080 devicePixelRatio=${process.env.SCALE ?? 1}}`, '--host-resolver-rules=MAP site.test 127.0.0.1'],
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const worker = await (await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('background.js'))).worker();
const ext = [...(await browser.extensions()).values()].find((e) => e.name === 'Phone Handoff');
const address = `http://site.test:${port}/page?a=1&b=two#part`;
const page = await browser.newPage(); await page.goto(address);

const isPopup = (t) => t.url().endsWith('/popup.html');
const open = async (how = () => page.triggerExtensionAction(ext)) => {
  const wait = browser.waitForTarget(isPopup); await how();
  const popup = await (await wait).asPage(); await sleep(400);
  return popup;
};
const shut = async () => { // a popup may already have closed by itself
  for (const t of browser.targets().filter(isPopup)) await (await t.asPage()).evaluate(() => window.close()).catch(() => {});
  await sleep(300); assert.ok(!browser.targets().some(isPopup), 'popup closed');
};
let shot = 0;
const scan = async (popup) => {
  const png = PNG.sync.read(Buffer.from(await popup.screenshot(process.env.SHOTS ? { path: `${process.env.SHOTS}/qr${shot++}.png` } : {})));
  return jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data;
};
const select = async (id, where = page.mainFrame()) => {
  for (const f of page.frames()) await f.evaluate(() => getSelection().removeAllRanges());
  await where.evaluate((i) => {
  document.activeElement.blur(); getSelection().removeAllRanges();
  const e = i && document.getElementById(i); if (!e) return;
  if (e.select) { e.focus(); e.select(); } else getSelection().selectAllChildren(e);
  }, id);
};
const codeFor = async (id, where) => { await select(id, where); const popup = await open(); const got = await scan(popup); const shown = await popup.$eval(':checked', (e) => e.value); const status = await popup.$eval('#status', (e) => e.textContent); return { popup, got, shown, status }; };
let passed = 0;
const check = async (name, fn) => { await fn(); await shut(); await select(); passed++; console.log('ok -', name); };

await check('this page, with its full address', async () => {
  const { popup, got, shown } = await codeFor(); assert.equal(got, address); assert.equal(shown, 'page');
  assert.ok(await popup.$eval('#choices', (e) => e.hidden));
});
await check('highlighted text, and back to the page', async () => {
  const { popup, got, shown } = await codeFor('plain'); assert.equal(got, 'Meet at 5 pm, gate 3'); assert.equal(shown, 'text');
  await popup.click('[value=page]'); assert.equal(await scan(popup), address);
});
await check('a highlighted link gives where it goes, or its words', async () => {
  const { popup, got } = await codeFor('link'); assert.equal(got, 'https://example.org/long/path?id=42');
  await popup.click('[value=text]'); assert.equal(await scan(popup), 'this article');
});
await check('Hindi, emoji and accents', async () => assert.equal((await codeFor('hindi')).got, 'नमस्ते दुनिया 👋 café'));
await check('an address without https gets it', async () => assert.equal((await codeFor('www')).got, 'https://www.example.com/menu'));
await check('text in a box, never from a password box', async () => {
  const a = await codeFor('box'); assert.equal(a.got, 'in a text box'); await shut();
  assert.equal((await codeFor('pw')).got, address);
});
await check('text inside an embedded page', async () => assert.equal((await codeFor('plain', page.frames()[1])).got, 'Meet at 5 pm, gate 3'));
await check('the longest text still scans; longer says so', async () => {
  const a = await codeFor('long'); assert.equal(a.got, 'abcdefghi '.repeat(99).trim());
  const [w, h] = await a.popup.evaluate(() => [document.body.offsetWidth, document.body.offsetHeight]); assert.ok(w < 800 && h < 600, `${w}x${h}`); await shut();
  const b = await codeFor('huge'); assert.equal(b.got, undefined); assert.equal(b.status, 'This is too long to scan easily. Highlight about 50% less.');
});
await check('addresses a phone cannot open', async () => {
  const a = await codeFor('local'); assert.equal(a.got, undefined); assert.match(a.status, /only works on this computer/); await shut();
  const inner = await browser.newPage(); await inner.goto('chrome://version');
  const popup = await open(() => inner.triggerExtensionAction(ext)); assert.match(await popup.$eval('#status', (e) => e.textContent), /only works on this computer|browser's own pages/); assert.equal(await scan(popup), undefined); await inner.close();
});
await check('the right-click menu, once', async () => {
  await page.bringToFront();
  const fire = () => worker.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }); chrome.contextMenus.onClicked.dispatch({ menuItemId: 'qr', linkUrl: 'https://example.net/from-menu' }, tab); });
  let popup = await open(fire); assert.equal(await scan(popup), 'https://example.net/from-menu'); await shut();
  popup = await open(); assert.equal(await scan(popup), address);
});
console.log(`${passed} checks passed`);
await browser.close(); site.close();
