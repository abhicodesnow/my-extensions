// Runs the extension in a real browser on test videos. Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave). Needs ffmpeg.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';

const dir = mkdtempSync(`${process.env.TMPDIR || tmpdir()}/pins-`);
const make = (name, secs) => { execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `testsrc=size=320x180:rate=30`, '-t', String(secs), '-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-g', '15', '-b:v', '150k', `${dir}/${name}`]); return readFileSync(`${dir}/${name}`); };
const videos = { '/a.webm': make('a.webm', 20), '/b.webm': make('b.webm', 10) };
const load = (src) => `fetch('${src}').then((r) => r.blob()).then((b) => { v.src = URL.createObjectURL(b); })`;
// Like YouTube: controls over the video that hide when the mouse is still (unless paused), a bar that seeks where you click, and its own "p" key.
// Also like YouTube: the slider is a transparent 44 px grab area around a thin line, next to an empty 0 px "progress" element.
const player = `<div id=player style="position:relative;width:800px;height:450px;background:#000">
  <video style="width:100%;height:100%" muted></video>
  <div class=controls style="position:absolute;left:0;right:0;bottom:0;height:60px;transition:opacity .1s">
    <div class=zone style="position:absolute;left:12px;right:12px;bottom:32px;height:20px"></div>
    <div class=progress-host style="position:absolute;left:12px;right:12px;bottom:42px;height:0"></div>
    <div class=bar role=slider aria-valuemax=20 style="position:absolute;left:12px;right:12px;bottom:20px;height:44px">
      <div class=line style="position:absolute;left:0;right:0;top:20px;height:4px;background:#888"></div></div></div></div>
  <input id=box>
  <script>
    const v = document.querySelector('video'), controls = document.querySelector('.controls'), bar = document.querySelector('.bar');
    window.barClicks = 0; window.siteKeys = 0; window.previews = 0;
    // Like YouTube's seek preview: it watches the mouse across the page and the player, and checks the position against its bar.
    const onZone = (e) => { const r = document.querySelector('.zone').getBoundingClientRect(); return e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom; };
    addEventListener('mousemove', (e) => onZone(e) && previews++, true);
    document.getElementById('player').addEventListener('mousemove', (e) => onZone(e) && previews++);
    addEventListener('mousedown', (e) => onZone(e) && previews++, true);
    for (const el of document.querySelectorAll('.zone, .bar')) el.addEventListener('mouseover', () => previews++);
    let idle; const wake = () => { controls.style.opacity = 1; clearTimeout(idle); idle = setTimeout(() => { if (!v.paused) controls.style.opacity = 0; }, 1500); };
    document.getElementById('player').addEventListener('mousemove', wake); v.addEventListener('pause', wake); wake();
    // Like YouTube's watch page: while playing, the controls hide the moment the mouse leaves the player.
    document.getElementById('player').addEventListener('mouseleave', () => { if (!v.paused) { clearTimeout(idle); controls.style.opacity = 0; } });
    bar.addEventListener('click', (e) => { barClicks++; const r = bar.getBoundingClientRect(); v.currentTime = ((e.clientX - r.left) / r.width) * v.duration; });
    document.addEventListener('keydown', (e) => { if (e.key === 'p') siteKeys++; });
    ${load('/a.webm')};
  </script>`;
const pages = {
  '/player': `<body style=margin:0>${player}`,
  '/native': `<body style=margin:0><video controls muted style="width:800px;height:450px"></video><script>const v = document.querySelector('video'); ${load('/a.webm')}</script>`,
  '/outer': `<body style=margin:0><p>An article with an embedded video.</p><iframe src="/player?embed=1" style="width:820px;height:520px;border:0"></iframe>`,
  '/spa': `<body style=margin:0>${player.replace(`${load('/a.webm')};`, `${load('/a.webm')}; window.swap = (src, path) => { history.pushState(null, '', path); ${load('SRC').replace("'SRC'", 'src')}; };`)}`,
};
const site = createServer((q, r) => {
  const path = q.url.split('?')[0];
  if (videos[path]) { r.setHeader('content-type', 'video/webm'); return r.end(videos[path]); }
  r.setHeader('content-type', 'text/html'); r.end(pages[path] ?? 'not found');
}).listen(0);
const origin = `http://localhost:${site.address().port}`;

const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, defaultViewport: { width: 1000, height: 700 }, enableExtensions: [process.env.EXT ?? `${import.meta.dirname}/../extension`] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await browser.newPage();
const ready = (f = page) => f.waitForFunction(() => document.querySelector('video')?.duration > 0);
const state = (f = page) => f.evaluate(() => { const v = document.querySelector('video'); return { t: +v.currentTime.toFixed(2), paused: v.paused, barClicks: window.barClicks, siteKeys: window.siteKeys, count: +(document.querySelector('video-pins')?.dataset.count ?? 0), open: !!document.querySelector('video-pins')?.matches(':popover-open') }; });
const seek = (t, f = page) => f.evaluate((t) => { const v = document.querySelector('video'); v.pause(); v.currentTime = t; }, t);
// Where a pin at time t sits on the test page's bar (12 px in from each side, 40 px up from the bottom, 4 px tall).
const onBar = (t, box = { x: 0, y: 0, w: 800, h: 450 }) => ({ x: box.x + 12 + ((box.w - 24) * t) / 20, y: box.y + box.h - 40 - 2 });
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };

await page.goto(`${origin}/player`); await ready();

await check('P pins the current moment, and the site does not also get the key', async () => {
  await seek(5); await sleep(200);
  await page.keyboard.press('p'); await sleep(400);
  const s = await state(); assert.equal(s.count, 1); assert.equal(s.siteKeys, 0); assert.ok(s.open);
});

await check('the pin sits on the progress bar: clicking it jumps back, and the bar itself does not also seek', async () => {
  await seek(12); await sleep(200);
  const at = onBar(5);
  await page.mouse.move(at.x, at.y - 30); await page.mouse.move(at.x, at.y); await sleep(250);
  await page.mouse.click(at.x, at.y); await sleep(300);
  const s = await state(); assert.equal(s.t, 5); assert.equal(s.barClicks, 0);
});

await check("pointing at a pin with a shaky hand doesn't keep popping the site's own seek preview", async () => {
  const at = onBar(5);
  await page.mouse.move(at.x, at.y - 60); await page.mouse.move(at.x, at.y); await sleep(200);
  await page.evaluate(() => (window.previews = 0));
  for (const [dx, dy] of [[4, 0], [-4, 0], [3, 5], [-3, -5], [5, 3], [-5, 4], [0, 7], [2, -7], [0, 0]]) { await page.mouse.move(at.x + dx, at.y + dy); await sleep(60); }
  assert.equal(await page.evaluate(() => previews), 0, 'the site saw the pointer');
  await seek(12); await sleep(150);
  await page.mouse.click(at.x + 5, at.y + 6); await sleep(300); // a click a little off the line still hits the pin
  const s = await state(); assert.equal(s.t, 5); assert.equal(s.barClicks, 0);
});

await check('pointing at a pin while the video plays: the pin stays put and steady, with no seek preview (no flicker)', async () => {
  const at = onBar(5);
  await page.evaluate(() => document.querySelector('video').play());
  await page.mouse.move(at.x, at.y - 120); await sleep(200);
  for (let k = 6; k >= 0; k--) { await page.mouse.move(at.x, at.y - k * 10); await sleep(25); } // arrive from above, across the bar area
  await page.evaluate(() => (window.previews = 0));
  const timeline = [];
  for (let i = 0; i < 20; i++) {
    await page.mouse.move(at.x + (i % 3) - 1, at.y + ((i % 2) ? 1 : -1)); await sleep(100);
    timeline.push(await page.evaluate(({ x, y }) => (document.elementsFromPoint(x, y)[0]?.tagName === 'VIDEO-PINS' ? 'P' : '.'), at));
  }
  assert.equal(timeline.join(''), 'P'.repeat(20), `pin on top over 2 s: ${timeline.join('')}`);
  assert.equal(await page.evaluate(() => previews), 0, 'no seek preview');
  await page.mouse.move(400, 150); await sleep(2200); // move off: everything goes back to normal (controls hide when idle)
  assert.equal(await page.evaluate(({ x, y }) => document.elementsFromPoint(x, y)[0]?.tagName, at), 'DIV', 'pins hide with the controls again');
  await page.evaluate(() => document.querySelector('video').pause()); await sleep(200);
});

await check('pins hide with the controls (clicks then reach the site as normal) and come back with them', async () => {
  await page.evaluate(() => document.querySelector('video').play()); await page.mouse.move(400, 200); await sleep(2200); // mouse still: controls hide
  const at = onBar(5);
  await page.evaluate(() => document.querySelector('video').pause()); await page.evaluate(() => (document.querySelector('.controls').style.opacity = 0)); await sleep(300);
  await page.mouse.click(at.x, at.y); await sleep(200);
  assert.equal((await state()).barClicks, 1, 'hidden pin let the click through');
  await page.mouse.move(at.x, at.y - 20); await sleep(300); // controls show again
  await seek(15); await sleep(200);
  await page.mouse.click(at.x, at.y); await sleep(300);
  assert.equal((await state()).t, 5);
});

await check('typing p in a text box is just typing', async () => {
  await page.click('#box'); await page.keyboard.type('pop'); await sleep(300);
  const s = await state(); assert.equal(s.count, 1); assert.equal(s.siteKeys, 2);
  assert.equal(await page.$eval('#box', (b) => b.value), 'pop');
});

await check('pins are saved: still there after a reload, and with a time in the address (?t=3)', async () => {
  await page.goto(`${origin}/player?t=3`); await ready(); await sleep(700);
  assert.equal((await state()).count, 1);
});

await check('right-click removes a pin', async () => {
  const at = onBar(5);
  await page.mouse.move(at.x, at.y - 20); await page.mouse.move(at.x, at.y); await sleep(250);
  await page.mouse.click(at.x, at.y, { button: 'right' }); await sleep(400);
  assert.equal((await state()).count, 0);
  await page.reload(); await ready(); await sleep(700); assert.equal((await state()).count, 0);
});

await check('the "removed" and "pinned" messages go away by themselves, also when no pin is left', async () => {
  const bright = async () => { const b = await page.screenshot({ encoding: 'base64', captureBeyondViewport: false }); return b; };
  await page.mouse.move(400, 100); await seek(9); await sleep(400);
  const clean = await bright(), at = onBar(9);
  const gone = async (what) => { await page.mouse.move(400, 100); await sleep(2600); assert.equal(await page.evaluate(() => { const h = document.querySelector('video-pins'); return !h || getComputedStyle(h).display === 'none' || !h.getClientRects().length; }), true, `${what}: nothing of the extension is left on screen`); assert.equal(await bright(), clean, `${what}: the page looks as before`); };
  await page.keyboard.press('p'); await sleep(300); await page.mouse.move(at.x, at.y - 20); await page.mouse.move(at.x, at.y); await sleep(250);
  await page.mouse.click(at.x, at.y, { button: 'right' }); await sleep(300); assert.notEqual(await bright(), clean, 'the message does show first');
  await gone('last pin removed');
  // With another pin left, and the pointer resting on it while the message runs out.
  await page.keyboard.press('p'); await seek(15); await sleep(200); await page.keyboard.press('p'); await sleep(2100); const other = onBar(15); await page.mouse.move(400, 100); await sleep(300); const two = await bright();
  await page.keyboard.press('p'); await page.mouse.move(other.x, other.y - 20); await page.mouse.move(other.x, other.y); await sleep(2300); await page.mouse.move(400, 100); await sleep(350); assert.equal(await bright(), two, 'message gone although the pointer rested on a pin');
  for (const t of [9, 15]) { const q = onBar(t); await page.mouse.move(q.x, q.y - 20); await page.mouse.move(q.x, q.y); await sleep(200); await page.mouse.click(q.x, q.y, { button: 'right' }); await sleep(200); } await seek(9); await gone('both removed');
});

await check('fullscreen: pins show on top and still jump', async () => {
  await seek(8); await sleep(200); await page.keyboard.press('p'); await sleep(300);
  await page.evaluate(() => document.getElementById('player').requestFullscreen()); await sleep(600);
  await seek(2); await sleep(200);
  const at = onBar(8, { x: 0, y: 0, w: 1000, h: 700 });
  await page.mouse.move(at.x, at.y - 20); await page.mouse.move(at.x, at.y); await sleep(300);
  assert.ok((await state()).open);
  await page.evaluate(() => (window.previews = 0));
  for (const [dx, dy] of [[4, 0], [-4, 3], [3, -6], [0, 0]]) { await page.mouse.move(at.x + dx, at.y + dy); await sleep(60); }
  assert.equal(await page.evaluate(() => previews), 0, 'in fullscreen the site saw the pointer on the pin');
  await page.mouse.click(at.x, at.y); await sleep(300);
  assert.equal((await state()).t, 8);
  await page.evaluate(() => document.exitFullscreen()); await sleep(400);
});

await check("a video with the browser's own controls gets its own slim track", async () => {
  await page.goto(`${origin}/native`); await ready(); await seek(10); await sleep(200);
  await page.keyboard.press('p'); await sleep(300);
  await seek(1); await sleep(200);
  const x = 12 + (776 * 10) / 20, y = 450 - 10;
  await page.mouse.move(x, y - 40); await page.mouse.move(x, y); await sleep(300);
  await page.mouse.click(x, y); await sleep(300);
  assert.equal((await state()).t, 10);
});

await check('fullscreen on the video itself (plain controls): pins still jump, and right-click removes', async () => {
  await page.evaluate(() => document.querySelector('video').requestFullscreen()); await sleep(600);
  await seek(3); await sleep(200);
  const x = 12 + (976 * 10) / 20, y = 700 - 10;
  await page.mouse.move(x, y - 40); await page.mouse.move(x, y); await sleep(300);
  await page.mouse.click(x, y); await sleep(300);
  assert.equal((await state()).t, 10);
  await page.mouse.click(x, y, { button: 'right' }); await sleep(400);
  assert.equal((await state()).count, 0);
  await page.evaluate(() => document.exitFullscreen()); await sleep(400);
});

await check('a video inside an iframe: click into it, press P', async () => {
  await page.goto(`${origin}/outer`);
  const frame = await (await page.waitForSelector('iframe')).contentFrame(); await ready(frame);
  await seek(6, frame); await sleep(200);
  await page.mouse.click(400, 260); await sleep(200); // focus the frame (this toggles nothing: the test player has no click-to-play)
  await page.keyboard.press('p'); await sleep(400);
  assert.equal((await state(frame)).count, 1);
});

await check('a site that swaps videos without reloading keeps separate pins per video', async () => {
  await page.goto(`${origin}/spa`); await ready(); await seek(4); await sleep(200);
  await page.keyboard.press('p'); await sleep(300); assert.equal((await state()).count, 1);
  await page.evaluate(() => swap('/b.webm', '/spa?v=two')); await page.waitForFunction(() => Math.round(document.querySelector('video').duration) === 10); await sleep(700);
  assert.equal((await state()).count, 0, 'the second video has no pins');
  assert.equal((await state()).open, false, 'and nothing is drawn on it');
  await page.evaluate(() => swap('/a.webm', '/spa')); await page.waitForFunction(() => Math.round(document.querySelector('video').duration) === 20); await sleep(700);
  assert.equal((await state()).count, 1, 'the first one still has its pin');
});

await check("a message never shows up on the next video: not in fullscreen, and not when you switch while it's still showing", async () => {
  // With no pins, the extension's layer is open only if a message is on it.
  const traces = async (n = 1) => { let seen = 0; for (let i = 0; i < n; i++) { if (await page.evaluate(() => { const h = document.querySelector('video-pins'); return !!h && getComputedStyle(h).display !== 'none' && h.matches(':popover-open'); })) seen++; await sleep(40); } return seen; };
  const removeOnly = async () => {
    await page.goto(`${origin}/spa?v=${Math.random()}`); await ready(); await seek(9); await sleep(400);
    await page.keyboard.press('p'); await sleep(300);
    const q = onBar(9); await page.mouse.move(q.x, q.y - 20); await page.mouse.move(q.x, q.y); await sleep(200);
    await page.mouse.click(q.x, q.y, { button: 'right' }); await sleep(200); await page.mouse.move(400, 100);
    assert.equal((await state()).count, 0);
  };
  const next = async () => { await page.evaluate(() => swap('/b.webm', '/spa?v=next' + Math.random())); await page.waitForFunction(() => Math.round(document.querySelector('video').duration) === 10); await sleep(500); };

  await removeOnly(); await sleep(2300); await next();
  await page.evaluate(() => document.querySelector('#player').requestFullscreen()); await sleep(600);
  assert.equal(await traces(5), 0, 'the old message came back in fullscreen');
  await page.evaluate(() => document.exitFullscreen()); await sleep(500);
  assert.equal(await traces(5), 0, 'the old message came back after fullscreen');

  await removeOnly(); await next();
  assert.equal(await traces(3), 0, 'the message followed to the next video');
});

console.log(`${passed} checks passed`);
await browser.close(); site.close(); rmSync(dir, { recursive: true });
