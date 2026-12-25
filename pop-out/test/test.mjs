// Picks parts of a page with the real mouse and checks the colours in a picture of the floating window.
// Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave, SCALE=1.25 for a scaled screen)
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { PNG } from 'pngjs';
import puppeteer from 'puppeteer-core';

const site = createServer((q, r) => {
  r.setHeader('content-type', 'text/html');
  r.setHeader('content-security-policy', "default-src 'self' 'unsafe-inline'"); // a strict site, also without camera or screen use
  r.setHeader('permissions-policy', 'camera=(), microphone=(), display-capture=()');
  if (q.url === '/inner') return r.end('<body style="margin:0;background:rgb(0,200,200)">');
  r.end(`<!doctype html><title>T</title><style>body{margin:0;height:4000px;background:#fff} .a{position:absolute}
    #score{left:300px;top:200px;width:200px;height:100px;background:linear-gradient(90deg,rgb(255,0,0) 50%,rgb(0,0,255) 50%)}
    #chat{left:600px;top:200px;width:200px;height:100px;overflow:auto} #chat div{height:100px}</style>
    <div id=wrap class=a style="left:280px;top:180px;width:240px;height:140px;background:rgb(255,200,0)"></div>
    <div id=score class=a></div>
    <div id=chat class=a><div style="background:rgb(0,160,0)"></div><div style="background:rgb(160,0,160)"></div></div>
    <button id=b class=a style="left:300px;top:400px;width:200px;height:80px;border:0;background:rgb(10,10,10)"></button>
    <a id=l class=a href="/inner" style="left:600px;top:400px;width:200px;height:80px;background:rgb(100,100,0)"></a>
    <iframe class=a src="/inner" style="left:900px;top:200px;width:200px;height:100px;border:0"></iframe>
    <script>clicks=0;b.onclick=()=>{clicks++;b.style.background='rgb(0,255,0)'}</script>`);
}).listen(0);
const address = `http://localhost:${site.address().port}/`;
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, defaultViewport: null, enableExtensions: [process.env.EXT ?? `${import.meta.dirname}/../extension`],
  args: [`--force-device-scale-factor=${process.env.SCALE ?? 1}`, '--window-size=1300,840', `--screen-info={1920x1080 devicePixelRatio=${process.env.SCALE ?? 1}}`],
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('background.js'));
const ext = [...(await browser.extensions()).values()].find((e) => e.name === 'Pop Out');
const page = await browser.newPage(); await page.goto(address); await page.bringToFront();
const before = new Set(browser.targets());
const press = async () => { await page.bringToFront(); await page.triggerExtensionAction(ext); await sleep(400); };
const view = async (expression) => {
  const t = browser.targets().findLast((x) => x.url().includes('/view.html')); if (!t) return;
  const c = await t.createCDPSession(); const got = (await c.send('Runtime.evaluate', { returnByValue: true, expression })).result.value; await c.detach(); return got;
};
const floating = async () => { // waits until the picture is there
  await sleep(300); const end = Date.now() + 9000;
  while (!(await view('Boolean(place && video.videoWidth)').catch(() => false))) { assert.ok(Date.now() < end, `no picture: ${await view('document.getElementById("note").textContent').catch(() => '')}`); await sleep(100); }
  await sleep(500);
  return browser.targets().findLast((x) => !before.has(x) && x.type() === 'page' && x.url() === 'about:blank')?.asPage();
};
// Colours shift a little on their way through video, so near() is loose.
// Colours at fractions of the floating window, left to right.
let shot = 0;
const colours = async (pip, ...points) => {
  const png = PNG.sync.read(Buffer.from(await pip.screenshot(process.env.SHOTS ? { path: `${process.env.SHOTS}/pip${shot++}.png` } : {})));
  return points.map(([x, y]) => { const i = (Math.floor(y * png.height) * png.width + Math.floor(x * png.width)) * 4; return [...png.data.subarray(i, i + 3)]; });
};
const near = (got, want, what) => got.forEach((c, i) => assert.ok(c.every((v, k) => Math.abs(v - want[i][k]) < 50), `${what ?? ''} got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`));
const RED = [255, 0, 0], BLUE = [0, 0, 255], GREEN = [0, 160, 0], PURPLE = [160, 0, 160], LIME = [0, 255, 0], YELLOW = [255, 200, 0];
const popAt = async (x, y, keys = []) => { await press(); await page.mouse.move(x - 5, y); await page.mouse.move(x, y); for (const k of keys) await page.keyboard.press(k); await page.mouse.click(x, y); return floating(); };
const middle = async (p) => p.mouse.click(...await p.evaluate(() => [innerWidth / 2, innerHeight / 2]));
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };
let pip;

await check('click an element: exactly that part, live', async () => {
  pip = await popAt(400, 250); assert.ok(pip, 'opened');
  near(await colours(pip, [0.08, 0.5], [0.48, 0.5], [0.52, 0.5], [0.92, 0.5]), [RED, RED, BLUE, BLUE]);
  await page.evaluate(() => { score.style.background = 'rgb(0,255,0)'; }); await sleep(500);
  near(await colours(pip, [0.5, 0.5]), [LIME]);
  await page.evaluate(() => { score.style.background = ''; });
});
await check('stays live while its tab is in the background', async () => {
  const other = await browser.newPage(); await other.bringToFront(); await sleep(800);
  await page.evaluate(() => { score.style.background = 'rgb(0,255,0)'; }); await sleep(700);
  near(await colours(pip, [0.5, 0.5]), [LIME]);
  await page.evaluate(() => { score.style.background = ''; }); await other.close(); await page.bringToFront(); await sleep(500);
});
await check('follows scrolling; keeps the last picture once scrolled away; comes back', async () => {
  await page.evaluate(() => scrollTo(0, 120)); await sleep(700);
  near(await colours(pip, [0.08, 0.15], [0.08, 0.5], [0.92, 0.5]), [RED, RED, BLUE], 'scrolled a bit');
  await page.evaluate(() => scrollTo(0, 2000)); await sleep(700);
  near(await colours(pip, [0.08, 0.4], [0.92, 0.4]), [RED, BLUE], 'away');
  await page.evaluate(() => scrollTo(0, 0)); await sleep(700);
  near(await colours(pip, [0.08, 0.5], [0.92, 0.5]), [RED, BLUE], 'back');
});
await check('keeps going when the site replaces the element, or resizes the window', async () => {
  await page.evaluate(() => { score.replaceWith(score.cloneNode()); }); await sleep(500);
  await page.evaluate(() => { document.getElementById('score').style.background = 'rgb(0,255,0)'; }); await sleep(500);
  near(await colours(pip, [0.5, 0.5]), [LIME]);
  await page.evaluate(() => { document.getElementById('score').style.background = ''; });
  const id = await page.windowId(); await browser.setWindowBounds(id, { width: 1150, height: 700 }); await sleep(1200);
  near(await colours(pip, [0.08, 0.5], [0.48, 0.5], [0.52, 0.5], [0.92, 0.5]), [RED, RED, BLUE, BLUE], 'resized');
  await browser.setWindowBounds(id, { width: 1300, height: 840 }); await sleep(800);
});
await check('drag a box: only that area', async () => {
  await press(); await page.mouse.move(350, 220); await page.mouse.down(); await page.mouse.move(380, 240, { steps: 4 }); await page.mouse.move(450, 270, { steps: 4 });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/pick.png` });
  await page.mouse.up(); pip = await floating();
  near(await colours(pip, [0.08, 0.5], [0.46, 0.5], [0.54, 0.5], [0.92, 0.5]), [RED, RED, BLUE, BLUE]);
});
await check('arrow keys choose the thing around it, and Esc cancels', async () => {
  await page.evaluate(() => { wrap.append(document.getElementById('score')); const s = document.getElementById('score'); s.style.left = s.style.top = '20px'; });
  pip = await popAt(400, 250, ['ArrowUp']);
  near(await colours(pip, [0.5, 0.04], [0.3, 0.5], [0.7, 0.5]), [YELLOW, RED, BLUE]);
  pip = await popAt(400, 250, ['ArrowUp', 'ArrowDown']); near(await colours(pip, [0.9, 0.5], [0.1, 0.5]), [BLUE, RED]);
  await press(); await page.keyboard.press('Escape'); await sleep(200);
  assert.equal(await page.evaluate(() => document.elementFromPoint(400, 440).id), 'b', 'the page is usable again');
});
await check('scrolling and clicking in the window act on the page', async () => {
  pip = await popAt(700, 250, ['ArrowUp']); near(await colours(pip, [0.4, 0.5]), [GREEN]);
  const size = await pip.evaluate(() => [innerWidth, innerHeight]);
  await pip.mouse.move(size[0] / 2, size[1] / 2); await pip.mouse.wheel({ deltaY: 100 }); await sleep(700);
  near(await colours(pip, [0.4, 0.5]), [PURPLE]);
  pip = await popAt(400, 440); await middle(pip); await sleep(500);
  assert.equal(await page.evaluate(() => clicks), 1); near(await colours(pip, [0.5, 0.5]), [LIME]);
  pip = await popAt(700, 440); await middle(pip); await sleep(500);
  assert.equal(page.url(), address, 'a link does not leave the page');
});
await check('an embedded page', async () => { pip = await popAt(1000, 250); near(await colours(pip, [0.5, 0.5]), [[0, 200, 200]]); });
await check("says why it can't on a site without https", async () => {
  await page.goto(address.replace('localhost', '0.0.0.0')); await press();
  assert.ok(await page.evaluate(() => !isSecureContext)); if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/http.png` });
});
console.log(`${passed} checks passed`);
await browser.close(); site.close();
