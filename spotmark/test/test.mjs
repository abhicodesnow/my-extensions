// Runs the extension in real Chrome. Usage: npm i && npm test
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const here = import.meta.dirname;
const shots = process.env.SHOTS; // optional folder for screenshots
const server = createServer((q, r) => r.setHeader('content-type', 'text/html').end(readFileSync(`${here}/chat.html`))).listen(0);
const base = `http://localhost:${server.address().port}/chat/`;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true,
  enableExtensions: [`${here}/../extension`], defaultViewport: { width: 1100, height: 800 },
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const worker = await (await browser.waitForTarget((t) => t.type() === 'service_worker')).worker();
const bookmarks = () => worker.evaluate(async () => Object.values(await chrome.storage.local.get()).sort((a, b) => a.created - b.created));
const until = async (what, check, ms = 60000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
    const value = await check().catch(() => null);
    if (value) return value;
  }
  throw new Error(`Timed out: ${what}`);
};
const wordIn = (i) => (i % 10 ? `detail_${i}` : 'explain');

// Right-click a word in message i as a user would, then run the menu action.
async function bookmark(page, i) {
  await page.bringToFront();
  if (page.url().endsWith('virtual')) await page.evaluate((i) => { document.querySelector('main').scrollTop = i * 420; }, i);
  if (page.url().endsWith('older')) {
    await until('older messages', () => page.evaluate((i) => {
      if (document.querySelector(`[data-i="${i}"]`)) return true;
      const main = document.querySelector('main');
      main.scrollTop = 60;
      main.scrollTop = 0;
      return false;
    }, i));
  }
  await sleep(200);
  const point = await page.evaluate((i, word) => {
    const message = document.querySelector(`[data-i="${i}"]`);
    message.scrollIntoView({ block: 'center' });
    const walker = document.createTreeWalker(message, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const at = walker.currentNode.data.indexOf(word);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(walker.currentNode, at);
      range.setEnd(walker.currentNode, at + word.length);
      const box = range.getBoundingClientRect();
      return [box.left + box.width / 2, box.top + box.height / 2];
    }
  }, i, wordIn(i));
  const before = (await bookmarks()).length;
  await page.mouse.click(...point, { button: 'right' });
  await worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    await save(tab, 'menu');
  });
  return until('bookmark saved', async () => {
    const all = await bookmarks();
    return all.length > before && all.at(-1);
  }, 5000);
}
const visible = (page, i) => page.evaluate((i) => {
  const box = document.querySelector(`[data-i="${i}"]`)?.getBoundingClientRect();
  return Boolean(box) && box.top < innerHeight * 0.6 && box.bottom > innerHeight * 0.1;
}, i);
const open = (id) => worker.evaluate((id) => (opening = open(id)), id);
const chatTabs = async () => (await browser.pages()).filter((p) => p.url().startsWith(base));

for (const mode of ['late', 'older', 'virtual', 'reverse']) {
  const page = await browser.newPage();
  const load = async () => { await page.goto(base + mode); await sleep(mode === 'late' ? 3000 : 300); };
  await load();
  for (const i of [237, 230, 391]) {
    const bm = await bookmark(page, i);
    assert.ok(bm.label.startsWith(wordIn(i)), `${mode}: label "${bm.label}"`);

    await page.evaluate(() => { document.querySelector('main').scrollTop = location.pathname.endsWith('reverse') ? -1e9 : 0; });
    await sleep(300);
    let start = Date.now();
    await open(bm.id);
    await until(`${mode} ${i} same tab`, () => visible(page, i));
    const same = Date.now() - start;

    await page.goto('about:blank');
    start = Date.now();
    await open(bm.id);
    const fresh = await until('new tab', async () => (await chatTabs())[0]);
    await until(`${mode} ${i} new tab`, () => visible(fresh, i));
    const took = Date.now() - start;
    if (shots && mode === 'late' && i === 237) await fresh.screenshot({ path: `${shots}/jump.png` });
    await sleep(2200);
    assert.ok(await visible(fresh, i), `${mode} ${i}: drifted after the page settled`);
    await fresh.close();
    await load();
    console.log(`ok ${mode} message ${i}: same tab ${same} ms, new tab ${took} ms`);
  }
  await page.close();
}

// Text that no longer exists starts a long search, which a user scroll must stop.
const page = await browser.newPage();
await page.goto(base + 'virtual');
const gone = await bookmark(page, 100);
await worker.evaluate((bm) => chrome.storage.local.set({ [bm.id]: { ...bm, quote: 'nosuchtextanywhere' } }), gone);
await open(gone.id);
await sleep(3000);
const scrollTop = () => page.evaluate(() => document.querySelector('main').scrollTop);
const moving = await scrollTop();
await sleep(500);
assert.notEqual(await scrollTop(), moving, 'search should be running');
await page.mouse.move(600, 400);
await page.mouse.wheel({ deltaY: 100 });
await sleep(500);
const stopped = await scrollTop();
await sleep(800);
assert.equal(await scrollTop(), stopped, 'user scroll did not stop the search');
console.log('ok scrolling stops a search');

const popup = await browser.newPage();
await popup.setViewport({ width: 360, height: 560 });
await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);
await popup.waitForSelector('li');
const count = (await bookmarks()).length;
assert.equal((await popup.$$('li')).length, count);
if (shots) await popup.screenshot({ path: `${shots}/popup.png` });
await popup.click('.remove');
await until('delete', async () => (await bookmarks()).length === count - 1);
console.log('ok popup lists and deletes');

await browser.close();
server.close();
