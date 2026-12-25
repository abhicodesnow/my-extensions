// Runs the extension in a real browser on a test video. Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave). Needs ffmpeg.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';

const dir = mkdtempSync(`${process.env.TMPDIR || tmpdir()}/gestures-`);
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=320x180:rate=30', '-t', '20', '-c:v', 'libvpx-vp9', '-g', '15', '-b:v', '150k', `${dir}/v.webm`]);
const video = readFileSync(`${dir}/v.webm`);
// The video sits under a layer that toggles play on click, like YouTube's player.
const player = (id) => `<div id=${id} style="position:relative;width:640px;height:360px;background:#000">
  <video style="width:100%;height:100%" loop></video>
  <div class=cover style="position:absolute;inset:0"></div>
  <button style="position:absolute;left:10px;top:10px">menu</button></div>`;
const script = `<script>
  window.clicks = 0; window.dbl = 0; window.buttonClicks = 0;
  const v = document.querySelector('video');
  // Like YouTube: hold the mouse down for half a second to play at 2x, until you let go.
  let hold, holding = false, justHeld = false;
  document.querySelector('.cover').onpointerdown = () => { hold = setTimeout(() => { holding = true; v.playbackRate = 2; }, 500); };
  addEventListener('mouseup', () => { clearTimeout(hold); if (holding) { holding = false; justHeld = true; v.playbackRate = 1; } });
  document.querySelector('.cover').onclick = () => { if (justHeld) return (justHeld = false); clicks++; v.paused ? v.play() : v.pause(); };
  document.querySelector('.cover').ondblclick = () => dbl++;
  document.querySelector('button').onclick = () => buttonClicks++;
  fetch('/v.webm').then((r) => r.blob()).then((b) => { v.src = URL.createObjectURL(b); v.volume = 0.5; v.play(); });
</script>`;
const site = createServer((q, r) => {
  if (q.url === '/v.webm') { r.setHeader('content-type', 'video/webm'); return r.end(video); }
  r.setHeader('content-type', 'text/html');
  r.end(q.url === '/frame' ? `<body style=margin:0>${player('p')}${script}` : `<body style=margin:0>${player('p')}${script}<iframe src=/frame style="width:660px;height:380px;border:0;display:block"></iframe>`);
}).listen(0);

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, defaultViewport: { width: 1000, height: 800 },
  args: ['--autoplay-policy=no-user-gesture-required'], enableExtensions: [`${import.meta.dirname}/../extension`],
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ext = [...(await browser.extensions()).values()].find((e) => e.name === 'Video Gestures');
const page = await browser.newPage();
await page.goto(`http://localhost:${site.address().port}/`);
await page.waitForFunction(() => document.querySelector('video').currentTime > 0.3);
const frame = page.frames().find((f) => f.url().endsWith('/frame'));
await frame.waitForFunction(() => document.querySelector('video').currentTime > 0.3);
const v = (f = page) => f.evaluate(() => { const v = document.querySelector('video'); return { t: v.currentTime, rate: v.playbackRate, paused: v.paused, volume: v.volume, muted: v.muted, filter: v.style.filter, clicks, dbl, buttonClicks }; });
// A drag in a few big fast steps, or many small slow ones.
async function drag(x, y, dx, dy, { slow = false } = {}) {
  await page.mouse.move(x, y); await page.mouse.down();
  const n = slow ? Math.ceil(Math.hypot(dx, dy) / 3) : 6;
  for (let i = 1; i <= n; i++) { await page.mouse.move(x + (dx * i) / n, y + (dy * i) / n); await sleep(slow ? 40 : 8); }
  await page.mouse.up(); await sleep(150);
}
const paused = (f = page) => f.evaluate(() => document.querySelector('video').pause());
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };

await check('a plain click still reaches the site', async () => {
  await page.mouse.click(320, 200); await sleep(100);
  const s = await v(); assert.equal(s.clicks, 1); assert.equal(s.paused, true);
  await page.mouse.click(320, 200); await sleep(100); assert.equal((await v()).paused, false);
});

await check("holding still still gives the site its 2x speed, and letting go ends it", async () => {
  await page.mouse.move(320, 200); await page.mouse.down(); await sleep(800);
  assert.equal((await v()).rate, 2);
  await page.mouse.up(); await sleep(100);
  const s = await v(); assert.equal(s.rate, 1); assert.equal(s.paused, false);
});

await check('a slow drag never turns on 2x, and holding first then dragging goes back to normal speed', async () => {
  await page.mouse.move(560, 300); await page.mouse.down();
  for (let i = 1; i <= 15; i++) { await page.mouse.move(560, 300 - i * 4); await sleep(70); } // ~1 s
  assert.equal((await v()).rate, 1, 'during the drag');
  await page.mouse.up(); await sleep(700); assert.equal((await v()).rate, 1, 'after');
  await page.mouse.move(560, 300); await page.mouse.down(); await sleep(800);
  assert.equal((await v()).rate, 2, 'held');
  for (let i = 1; i <= 6; i++) { await page.mouse.move(560, 300 - i * 10); await sleep(20); }
  assert.equal((await v()).rate, 1, 'dragging cancels the 2x');
  await page.mouse.up(); await sleep(150);
  const s = await v(); assert.equal(s.rate, 1); assert.equal(s.paused, false);
});

await check('a fast sideways drag jumps ahead, then the video keeps playing, and the site sees no click', async () => {
  const before = await v();
  await drag(150, 200, 400, 0);
  const s = await v();
  assert.ok(s.t - before.t > 2, `jumped ${s.t - before.t}s`);
  assert.equal(s.paused, false); assert.equal(s.clicks, before.clicks); assert.equal(s.dbl, 0);
});

await check('a slow drag moves frame by frame (60 px ≈ 1 second, 2 px per frame)', async () => {
  await paused(); await sleep(100);
  const before = (await v()).t;
  await drag(150, 200, 60 + 12, 0, { slow: true }); // the first 12 px only start the gesture
  const d = (await v()).t - before;
  assert.ok(d > 0.7 && d < 1.4, `moved ${d}s`);
  await drag(300, 200, -(30 + 12), 0, { slow: true });
  const back = (await v()).t - before - d;
  assert.ok(back < -0.3 && back > -0.8, `back ${back}s`);
  assert.equal((await v()).paused, true, 'a paused video stays paused');
});

await check('up and down on the right half changes the volume, all the way down mutes', async () => {
  await drag(560, 250, 0, -120);
  assert.ok((await v()).volume > 0.6, 'louder');
  await drag(560, 100, 0, 300);
  const s = await v(); assert.equal(s.volume, 0); assert.equal(s.muted, true);
  await drag(560, 300, 0, -150); assert.equal((await v()).muted, false);
});

await check('up and down on the left half dims and brightens the video', async () => {
  await drag(100, 150, 0, 120); assert.match((await v()).filter, /brightness\(0\.[0-9]+\)/);
  await drag(100, 300, 0, -250); assert.match((await v()).filter, /brightness\(1\.[1-5]/);
});

await check("dragging on the site's own buttons is left alone", async () => {
  const before = await v();
  await drag(40, 22, 200, 0);
  assert.equal((await v()).t, before.t, 'no seek');
  await page.mouse.click(40, 22); assert.equal((await v()).buttonClicks, 1);
});

await check('works in fullscreen (the player, and the video itself), and the readout shows on top', async () => {
  for (const what of ['#p', '#p video']) {
    await page.evaluate((w) => document.querySelector(w).requestFullscreen(), what); await sleep(400);
    assert.ok(await page.evaluate(() => !!document.fullscreenElement));
    await page.evaluate(() => (document.querySelector('video').currentTime = 2)); await sleep(200);
    const before = (await v()).t;
    await page.mouse.move(300, 400); await page.mouse.down();
    for (let x = 300; x <= 700; x += 80) { await page.mouse.move(x, 400); await sleep(8); }
    assert.ok(await page.evaluate(() => document.querySelector('video-gestures-hud').matches(':popover-open')), 'readout visible');
    if (what === '#p' && process.env.SHOT) await page.screenshot({ path: process.env.SHOT }); // SHOT=file.png to see the readout
    await page.mouse.up(); await sleep(150);
    assert.ok((await v()).t - before > 1, `${what}: jumped`);
    await page.evaluate(() => document.exitFullscreen()); await sleep(400);
  }
});

await check('a video inside an iframe works too', async () => {
  await page.evaluate(() => scrollTo(0, 0));
  const before = await v(frame);
  await drag(560, 360 + 250, 0, -100);
  assert.ok((await v(frame)).volume > before.volume);
});

await check('clicking the icon turns it off and on', async () => {
  await page.triggerExtensionAction(ext); await sleep(300);
  const before = (await v()).volume;
  await drag(560, 250, 0, -100); assert.equal((await v()).volume, before, 'off');
  await page.triggerExtensionAction(ext); await sleep(300);
  await drag(560, 250, 0, -100); assert.ok((await v()).volume > before, 'on again');
});

console.log(`${passed} checks passed`);
await browser.close(); site.close(); rmSync(dir, { recursive: true });
