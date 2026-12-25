// Runs the extension in real Chrome: presses its button, drags a box, reads the clipboard. Usage: npm i && npm test
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

// The parts don't depend on each other, so they run side by side, each in its own browser.
const part = process.argv[2];
if (!part) {
  const codes = await Promise.all(['reading', 'pages', 'pdf', 'smart'].map((name) => new Promise((done) => {
    spawn(process.execPath, [import.meta.filename, name], { stdio: 'inherit' }).on('close', done);
  })));
  process.exit(codes.every((c) => c === 0) ? 0 : 1);
}

function stranger() { // some other extension, which Smart Clipboard must not listen to
  const dir = mkdtempSync(join(tmpdir(), 'stranger-'));
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ manifest_version: 3, name: 'Stranger', version: '1', background: { service_worker: 'sw.js' } }));
  writeFileSync(join(dir, 'sw.js'), '');
  return dir;
}

const texts = JSON.parse(readFileSync(`${import.meta.dirname}/samples/texts.json`));
const site = createServer((q, r) => {
  const name = decodeURIComponent(q.url.slice(1));
  if (/\.(png|pdf)$/.test(name)) { r.setHeader('content-type', name.endsWith('pdf') ? 'application/pdf' : 'image/png'); return r.end(readFileSync(`${import.meta.dirname}/samples/${name}`)); }
  r.setHeader('content-type', 'text/html');
  r.setHeader('content-security-policy', "default-src 'none'; img-src 'self'; media-src blob:; script-src 'nonce-a'; style-src 'nonce-a'; require-trusted-types-for 'script'");
  r.end(`<!doctype html><title>t</title><style nonce=a>body{margin:40px;background:#fff}img,video{display:block}</style>
    <img id=pic src="/small light.png"><br><video id=v muted width=600 height=120></video>
    <script nonce=a>
      const c=document.createElement('canvas');c.width=600;c.height=120;const x=c.getContext('2d');window.caption='First caption';
      setInterval(()=>{x.fillStyle='#234';x.fillRect(0,0,600,120);x.fillStyle='#fff';x.font='32px sans-serif';x.fillText(caption,40,70)},30);
      v.srcObject=c.captureStream(30);v.play();window.clicks=0;addEventListener('pointerdown',()=>clicks++);
    </script>`);
}).listen(0);
const base = `http://localhost:${site.address().port}/`;
const requests = [];
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, defaultViewport: null,
  args: ['--window-size=1000,800', `--force-device-scale-factor=${part === 'pages' ? 1.5 : 1}`], // a real window, not a simulated one
  enableExtensions: [realpathSync(`${import.meta.dirname}/../extension`), // its ID comes from this exact path
    ...(part === 'smart' ? [realpathSync(`${import.meta.dirname}/../../smart-clipboard/extension`), stranger()] : [])],
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await browser.defaultBrowserContext().overridePermissions(new URL(base).origin, ['clipboard-read', 'clipboard-sanitized-write']);
const page = await browser.newPage();
await page.goto(base);
const ext = [...(await browser.extensions()).values()].find((e) => e.name === 'Snip Text');
const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
const snip = async (tab, { x, y, width, height }, between = () => {}) => {
  await page.bringToFront(); await page.evaluate(() => navigator.clipboard.writeText('(nothing)')); await tab.bringToFront();
  await tab.triggerExtensionAction(ext);
  await sleep(700);
  await between();
  await tab.mouse.move(x, y); await tab.mouse.down(); await tab.mouse.move(x + width / 2, y + height / 2); await tab.mouse.move(x + width, y + height);
  if (process.env.SHOTS) await tab.screenshot({ path: `${process.env.SHOTS}/drag.png` });
  await tab.mouse.up();
  if (tab !== page) { await sleep(3500); await page.bringToFront(); }
  for (let i = 0; i < 80; i++) { const t = await clipboard(); if (t !== '(nothing)') return t; await sleep(100); }
  return null;
};
const words = (t) => t.split(/\s+/).filter(Boolean);
const share = (got, want) => { const left = words(got); const w = words(want); return w.filter((x) => { const i = left.indexOf(x); if (i >= 0) left.splice(i, 1); return i >= 0; }).length / w.length; };
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };
const box = (sel) => page.$eval(sel, (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });

if (part === 'reading') {
  for (const [name, want] of Object.entries(texts)) {
    await check(name, async () => {
      await page.$eval('#pic', async (e, src) => { e.src = src; await e.decode(); }, `/${name}.png`);
      const start = Date.now();
      const got = await snip(page, await box('#pic'));
      const s = share(got ?? '', want);
      console.log(`   ${Math.round(s * 100)}% in ${((Date.now() - start - 700) / 1000).toFixed(1)}s${s < 1 ? ' ' + JSON.stringify(got) : ''}`);
      assert.ok(s >= 0.85, name);
    });
  }
} else if (part === 'smart') {
  const worker = async (id, file) => (await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith(`${id}/${file}`))).worker();
  const smartId = 'lhjfgefmlaganegcnamhijlpaplbapgj';
  const smart = await worker(smartId, 'background.js');
  const state = () => smart.evaluate(async () => { const s = await chrome.storage.session.get(); return { top: s.history?.[0], count: s.history?.length ?? 0, skipped: s.skipped }; });
  const picture = async (text) => page.evaluate((t) => { window.caption = t; }, text).then(() => sleep(300));
  await check('snipped text is copied and saved in Smart Clipboard', async () => {
    assert.equal(await snip(page, await box('#v')), 'First caption');
    await sleep(200); assert.equal((await state()).top, 'First caption');
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/saved.png` });
  });
  await check('a card number is copied but not saved', async () => {
    await picture('4539 8210 4417 6053'); // not a valid card, like one with a misread digit
    assert.equal(await snip(page, await box('#v')), '4539 8210 4417 6053');
    await sleep(200); const s = await state();
    assert.equal(s.top, '(nothing)'); assert.match(s.skipped, /card number/); // '(nothing)' is this test's own copy
  });
  await check('paused, or switched off for this site: copied but not saved', async () => {
    await picture('Private caption');
    for (const off of [{ paused: true }, { paused: false, blocked: ['localhost'] }]) {
      await smart.evaluate((o) => chrome.storage.local.set(o), off);
      assert.equal(await snip(page, await box('#v')), 'Private caption');
      await sleep(200); assert.notEqual((await state()).top, 'Private caption');
    }
    await smart.evaluate(() => chrome.storage.local.clear());
  });
  await check('other extensions cannot add to it', async () => {
    const other = await (await browser.waitForTarget((t) => t.url().endsWith('/sw.js'))).worker();
    const before = await state();
    assert.equal(await other.evaluate((id) => chrome.runtime.sendMessage(id, { copied: 'forged' }).then(() => 'accepted', () => 'refused'), smartId), 'refused');
    assert.deepEqual(await state(), before);
  });
} else if (part === 'pages') {
  await check('a playing video is frozen at the moment you press the shortcut', async () => {
    const got = await snip(page, await box('#v'), () => page.evaluate(() => { window.caption = 'Second caption'; }));
    assert.equal(got, 'First caption');
  });
  await check('the page gets no clicks while you drag, and cannot look inside the overlay', async () => {
    assert.equal(await page.evaluate(() => window.clicks), 0);
    await sleep(2800);
    await page.triggerExtensionAction(ext); await sleep(600);
    assert.equal(await page.evaluate(() => document.documentElement.lastElementChild.shadowRoot), null);
  });
  await check('Esc cancels and leaves nothing behind', async () => {
    await page.keyboard.press('Escape'); await sleep(100);
    assert.equal(await page.evaluate(() => document.documentElement.children.length), 2);
    await page.mouse.click(500, 450); assert.equal(await page.evaluate(() => window.clicks), 1);
  });
  await check('works over a fullscreen video', async () => {
    await page.evaluate(() => v.requestFullscreen()); await sleep(500);
    assert.match(await snip(page, await page.evaluate(() => ({ x: 5, y: 5, width: innerWidth - 10, height: innerHeight - 10 }))), /^Second caption/); // the player's clock may follow
    await page.evaluate(() => document.exitFullscreen()); await sleep(300);
  });
  await check('an empty area copies nothing', async () => {
    await sleep(2500);
    assert.equal(await snip(page, { x: 680, y: 60, width: 250, height: 300 }), null);
  });
  await check('zoomed page', async () => {
    await page.evaluate(() => { document.body.style.zoom = 1.25; }); await sleep(200);
    const got = await snip(page, await box('#pic'));
    assert.ok(share(got ?? '', texts['small light']) > 0.95, JSON.stringify(got));
  });
} else {
  await check('a scanned PDF on a website', async () => {
    const pdf = await browser.newPage(); await pdf.goto(base + 'scan.pdf'); await sleep(2500);
    if (process.env.SHOTS) await pdf.screenshot({ path: `${process.env.SHOTS}/pdf.png` });
    const got = await snip(pdf, { x: 200, y: 60, width: 780, height: 600 });
    console.log('  ', JSON.stringify(got));
    assert.ok(share(got ?? '', texts['scanned page']) > 0.85);
  });
  await check('a PDF on this computer', async () => { // needs "Allow access to file URLs", which the test browser turns on
    const pdf = await browser.newPage(); await pdf.goto(`file://${import.meta.dirname}/samples/scan.pdf`); await sleep(1500);
    const got = await snip(pdf, { x: 200, y: 60, width: 780, height: 600 });
    assert.ok(share(got ?? '', texts['scanned page']) > 0.85, JSON.stringify(got));
  });
  await check('a page that refuses extensions shows ✕ on the icon', async () => {
    const own = await browser.newPage(); await own.goto('chrome://version');
    await own.triggerExtensionAction(ext); await sleep(500);
    const worker = await (await browser.waitForTarget((t) => t.type() === 'service_worker')).worker();
    assert.equal(await worker.evaluate(async () => chrome.action.getBadgeText({ tabId: (await chrome.tabs.query({ active: true }))[0].id })), '✕');
  });
  await check('the reader cannot reach the internet, only its own files', async () => {
    const target = await browser.waitForTarget((t) => t.url().endsWith('reader.html'));
    const reader = await target.asPage();
    const go = (u) => reader.evaluate((u) => fetch(u, { mode: 'no-cors' }).then(() => 'sent', () => 'blocked'), u);
    assert.equal(await go(base), 'blocked');
    assert.equal(await go(`chrome-extension://${ext.id}/manifest.json`), 'sent');
  });
}
console.log(`${part}: ${passed} checks passed`);
await browser.close(); site.close();
