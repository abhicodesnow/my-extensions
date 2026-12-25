// Runs the extension in real Chrome. Usage: npm i && npm test
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import puppeteer from 'puppeteer-core';

const shots = process.env.SHOTS; // optional folder for screenshots
const server = createServer((q, r) => {
  // A strict policy, like the ones AI chat sites use.
  r.setHeader('content-security-policy', "default-src 'none'; script-src 'nonce-a'; style-src 'nonce-a'; require-trusted-types-for 'script'");
  r.setHeader('content-type', 'text/html');
  r.end(`<!doctype html><title>t</title><style nonce="a">body{font:18px sans-serif;margin:60px;background:#26384f;color:#fff}*{position:relative}button{font:inherit}</style>
    <h1>An ordinary page</h1><button>0</button><script nonce="a">const b=document.querySelector('button');b.onclick=()=>b.textContent++</script>`);
}).listen(0);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true,
  enableExtensions: [`${import.meta.dirname}/../extension`], defaultViewport: { width: 1200, height: 800 },
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const worker = await (await browser.waitForTarget((t) => t.type() === 'service_worker')).worker();
const page = await browser.newPage();
await page.goto(`http://localhost:${server.address().port}/`);
const cdp = await page.createCDPSession();

// The shadow root is closed, so read the petals through the debugger.
async function petals() {
  const { root } = await cdp.send('DOM.getDocument', { depth: -1, pierce: true });
  const html = root.children.find((n) => n.nodeName === 'HTML');
  const host = html.children.find((n) => n.localName === 'cherry-blossom');
  return host && host.shadowRoots[0].children.map((n) => n.attributes[1]);
}
const sizes = (list) => list.map((css) => parseFloat(css.match(/height: ?([\d.]+)/)[1]));

const popup = await browser.newPage();
await popup.setViewport({ width: 300, height: 480 });
await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);
const set = (id, value) => popup.$eval(`#${id}`, (el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }, value);

await page.bringToFront();
await sleep(3000);
const normal = await petals();
assert.ok(normal.length >= 6 && normal.length <= 14, `default rate gave ${normal.length} petals in 3 s`);
assert.ok(Math.max(...sizes(normal)) <= 14);
await page.click('button');
assert.equal(await page.$eval('button', (b) => b.textContent), '1');
assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight), false);
console.log('ok petals fall under a strict page policy, and clicks go through');

await set('maxSize', 40); await set('delay', 50); await set('fallSpeed', 0.5);
await page.bringToFront();
await sleep(4000);
const busy = await petals();
assert.ok(busy.length > normal.length * 2, `${busy.length} petals after lowering the delay`);
assert.ok(Math.max(...sizes(busy)) > 28 && Math.max(...sizes(busy)) <= 40);
if (shots) await page.screenshot({ path: `${shots}/blossom.png` });
console.log('ok maxSize, delay and fallSpeed apply live');

await set('fallSpeed', 5);
await page.bringToFront();
await sleep(16000);
const full = (await petals()).length;
assert.ok(full > 200 && full <= 250, `${full} petals at the limit`);
const fps = await page.evaluate(() => new Promise((done) => { let n = 0; const end = performance.now() + 2000; (function f(t) { n++; t < end ? requestAnimationFrame(f) : done(n / 2); })(0); }));
console.log(`ok capped at ${full} petals, page running at ${Math.round(fps)} fps`);

await popup.bringToFront();
if (shots) await popup.screenshot({ path: `${shots}/blossom-popup.png` });
await popup.click('#add');
assert.equal((await popup.$$('input[type=color]')).length, 4);
for (let i = 0; i < 3; i++) await popup.click('.remove');
assert.equal((await popup.$$('.remove')).length, 0, 'the last color cannot be removed');
await popup.$eval('input[type=color]', (el) => { el.value = '#3366ff'; el.dispatchEvent(new Event('input')); });
await set('fallSpeed', 0.2);
await page.bringToFront();
await sleep(4000);
assert.ok((await petals()).every((css) => /51, 102, 255|#3366ff/.test(css)), 'only the chosen color is left');
console.log('ok colors can be added, removed and changed');

await popup.bringToFront();
await popup.click('#enabled');
await page.bringToFront();
await sleep(300);
assert.equal(await petals(), undefined);
await popup.bringToFront();
await popup.click('#enabled');
await popup.click('#reset');
assert.deepEqual(await worker.evaluate(() => chrome.storage.local.get()), await popup.evaluate(() => blossomDefaults));
await page.bringToFront();
await sleep(1000);
assert.ok((await petals()).length);
console.log('ok on, off and reset');
await browser.close();
server.close();
