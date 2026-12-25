// Runs the extension in real Chrome. Usage: npm i && npm test
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import puppeteer from 'puppeteer-core';

const shots = process.env.SHOTS; // optional folder for screenshots
const server = createServer((q, r) => {
  // A strict policy, like the ones AI chat sites use.
  r.setHeader('content-security-policy', "default-src 'none'; script-src 'nonce-a'; style-src 'nonce-a'; require-trusted-types-for 'script'");
  r.setHeader('content-type', 'text/html');
  const dark = q.url.includes('dark');
  r.end(`<!doctype html><title>t</title><style nonce="a">body{font:18px sans-serif;margin:60px;height:640px;background:${dark ? '#1b2333' : '#fff'};color:${dark ? '#fff' : '#222'}}button{font:inherit}#grab{cursor:grab}</style>
    <h1>An ordinary page</h1><button>0</button> <a href="#x">A link</a> <span id="grab">Grab</span><div id="empty" ><br><br></div><dialog><p>Dialog</p></dialog>
    <script nonce="a">const b=document.querySelector('button');b.onclick=()=>b.textContent++;window.blocked=[];addEventListener('securitypolicyviolation',e=>blocked.push(e.violatedDirective+' '+e.blockedURI))</script>`);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true,
  enableExtensions: [`${import.meta.dirname}/../extension`], defaultViewport: { width: 1000, height: 700 },
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const worker = await (await browser.waitForTarget((t) => t.type() === 'service_worker')).worker();
const popup = await browser.newPage();
await popup.setViewport({ width: 300, height: 600 });
await popup.goto(`chrome-extension://${new URL(worker.url()).host}/popup.html`);
const set = (id, value) => popup.$eval(`#${id}`, (el, v) => {
  if (el.type === 'checkbox') { el.checked = v; el.dispatchEvent(new Event('change')); }
  else { el.value = v; el.dispatchEvent(new Event('input')); }
}, value);
const page = await browser.newPage();
await page.goto(base);
await sleep(500);

const shot = () => page.screenshot({ encoding: 'base64' });
// How many pixels differ between two screenshots, by how much, and their average color.
const compare = (a, b) => popup.evaluate(async (...images) => {
  const [p, q] = await Promise.all(images.map(async (data) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d');
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, image.width, image.height).data;
  }));
  let count = 0, strength = 0; const color = [0, 0, 0];
  for (let i = 0; i < p.length; i += 4) {
    const d = Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]);
    if (d < 12) continue;
    count++; strength += d; for (let k = 0; k < 3; k++) color[k] += q[i + k];
  }
  return { count, strength, color: color.map((c) => Math.round(c / (count || 1))) };
}, a, b);
async function wave(drag) {
  await page.bringToFront();
  await page.mouse.move(120, 450);
  if (drag) await page.mouse.down();
  for (let i = 1; i <= 45; i++) { await page.mouse.move(120 + i * 16, 450 + Math.sin(i / 5) * 110); await sleep(6); }
  const image = await shot();
  if (drag) await page.mouse.up();
  return image;
}

const still = await shot();
const first = await compare(still, await wave());
assert.ok(first.count > 800, `stardust changed ${first.count} pixels`);
await sleep(1500);
assert.equal((await compare(still, await shot())).count, 0, 'the trail must fade away completely');
console.log('ok stardust follows the mouse and fades to nothing');

await set('length', 4000);
await wave(); await sleep(1500);
assert.ok((await compare(still, await shot())).count > 300, 'a long trail is still there after 1.5 s');
await set('length', 200);
await sleep(4200);
await wave(); await sleep(400);
assert.equal((await compare(still, await shot())).count, 0, 'a short trail is gone after 0.4 s');
await set('length', 1500); await set('thickness', 45);
const thick = await compare(still, await wave()); await sleep(1800);
assert.ok(thick.count > first.count * 2, `${thick.count} thick pixels, ${first.count} normal`);
await set('opacity', 20);
const faint = await compare(still, await wave()); await sleep(1800);
assert.ok(faint.strength < thick.strength * 0.5, `strength ${faint.strength} faint, ${thick.strength} normal`);
console.log('ok length, thickness and opacity apply live');

await popup.bringToFront();
await popup.click('#reset');
while ((await popup.$$('.remove')).length) await popup.click('.remove');
await popup.$eval('ul input', (el) => { el.value = '#00aa44'; el.dispatchEvent(new Event('input')); });
const [r, g, b] = (await compare(still, await wave())).color; await sleep(1500);
assert.ok(g > r + 20 && g > b + 10, `trail color ${r},${g},${b}`);
await popup.bringToFront();
await popup.click('#reset');
console.log('ok trail colors apply');

await set('stardust', false);
assert.equal((await compare(still, await wave())).count, 0, 'no stardust when it is switched off');
const painted = await compare(still, await wave(true));
assert.ok(painted.count > 5000, `watercolor changed ${painted.count} pixels`);
await sleep(2500);
await set('stardust', true);
await page.evaluate(() => getSelection().empty());
console.log('ok dragging paints watercolor');

await page.click('button');
assert.equal(await page.$eval('button', (x) => x.textContent), '1');
await page.evaluate(() => document.querySelector('dialog').showModal());
await sleep(2500);
const dialog = await shot();
assert.ok((await compare(dialog, await wave())).count > 500, 'the trail shows above dialogs');
await page.evaluate(() => document.querySelector('dialog').close());
console.log('ok clicks go through, and the trail shows above dialogs');

await set('border', '#12ab9f');
await sleep(200);
const cursor = async (selector) => { await page.mouse.move(5, 5); await page.hover(selector); await sleep(100); return page.$eval(selector, (el) => getComputedStyle(el).cursor); };
for (const [selector, kind] of [['h1', 'text'], ['button', 'default'], ['a', 'pointer'], ['#empty', 'auto']])
  assert.match(await cursor(selector), new RegExp(`^url.*%2312ab9f.*, ${kind}$`), selector);
assert.equal(await cursor('#grab'), 'grab', 'special cursors are left alone');
assert.equal(await page.evaluate(() => document.querySelectorAll('h1[style],button[style],a[style],#empty[style]').length), 0, 'page elements are put back');
await page.evaluate(() => { document.querySelector('#empty').style.height = '3000px'; });
await page.hover('h1'); await page.mouse.wheel({ deltaY: 90 }); await page.mouse.move(125, 60);
assert.equal((await page.$$('a[style],button[style]')).length, 0, 'nothing is styled during a scroll');
await page.evaluate(() => { scrollTo(0, 0); document.querySelector('#empty').removeAttribute('style'); });
await sleep(500);
await set('pointer', false); await sleep(200);
assert.equal(await cursor('a'), 'pointer');
await set('pointer', true);
await sleep(300);
console.log('ok pointer border color, and the page is left clean');
// This page bans embedded images, so its visitors keep the normal pointer, with the right shape.
assert.ok((await page.evaluate(() => window.blocked)).every((x) => x.startsWith('img-src data')));

if (shots) {
  await popup.bringToFront(); await popup.click('#reset');
  for (const name of ['light', 'dark']) {
    await page.goto(base + name); await sleep(400); await wave();
    await page.screenshot({ path: `${shots}/dust-${name}.png` }); await sleep(1500);
    await wave(true); await page.screenshot({ path: `${shots}/bloom-${name}.png` }); await sleep(2000);
  }
  await popup.bringToFront(); await popup.screenshot({ path: `${shots}/trail-popup.png`, fullPage: true });
}
await popup.bringToFront();
await popup.click('#enabled');
await page.goto(base); await sleep(300);
const off = await shot();
assert.equal((await compare(off, await wave())).count, 0);
assert.equal(await cursor('a'), 'pointer');
console.log('ok off');
await browser.close();
server.close();
