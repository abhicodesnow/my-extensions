// Runs the extension in a real browser on a stand-in for WhatsApp Web, and checks that the real sign-in page is left alone.
// Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave; SHOTS=folder saves pictures)
import assert from 'node:assert/strict';
import { createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import * as pages from './page.mjs';

const dir = mkdtempSync(`${process.env.TMPDIR || tmpdir()}/shield-`);
execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-subj', '/CN=test', '-days', '1', '-keyout', `${dir}/k`, '-out', `${dir}/c`], { stdio: 'ignore' });
const server = createServer({ key: readFileSync(`${dir}/k`), cert: readFileSync(`${dir}/c`) }, (q, r) => { r.setHeader('content-type', 'text/html'); r.end(pages[q.url.slice(1)] ?? 'none'); }).listen(0);
const launch = (args) => puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, acceptInsecureCerts: true, defaultViewport: { width: 1360, height: 800 }, args, enableExtensions: [`${import.meta.dirname}/../extension`] });
const browser = await launch([`--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}`]);
const page = await browser.newPage();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const go = async (which) => { await page.mouse.move(30, 700); await page.goto(`https://web.whatsapp.com/${which}`); await sleep(400); };
const shot = (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
// Every piece of text and every picture in the private areas that can be read right now (nothing around it is blurring it).
const readable = (p = page) => p.evaluate(() => {
  const out = [], blur = (e) => { let b = 0; for (; e; e = e.parentElement) b = Math.max(b, +(getComputedStyle(e).filter.match(/blur\(([\d.]+)px\)/)?.[1] ?? 0)); return b; };
  for (const area of document.querySelectorAll('#pane-side, #main, #main ~ div:not(#expressions-panel-container)')) {
    const walk = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
    for (let n; (n = walk.nextNode());) if (n.data.trim() && blur(n.parentElement) < 8.9) out.push(n.data.trim().slice(0, 30));
    for (const i of area.querySelectorAll('img')) if (blur(i) < 15.9) out.push('picture');
  }
  return out;
});
const point = async (sel, dx = 0, dy = 0) => { const b = await page.$eval(sel, (e) => { e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await page.mouse.move(b.x + dx, b.y + dy); await sleep(450); };
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };

await check('nothing private can be read: chats, previews, photos, header, pinned message, messages, contact info, your draft', async () => {
  await go('normal'); assert.deepEqual(await readable(), []); await shot('hidden');
});

await check('pointing at a chat shows that chat, and only that one', async () => {
  await point('[data-testid=list-item-1]'); assert.deepEqual(await readable(), ['Aarav (Work)', '10:41', 'Can you send me the reports be', 'picture']); await shot('chat');
});

await check('pointing at a message shows only it; the empty space beside it shows nothing; its reaction button works', async () => {
  await point('[data-id=m2] .bubble'); assert.deepEqual((await readable()).filter((t) => /number/.test(t)), ['Private message number 2, plea']); await shot('message');
  await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointerleave'))); await sleep(300); assert.deepEqual(await readable(), [], 'hidden again when the pointer leaves the window'); await page.mouse.move(30, 700);
  await point('[data-id=m2] .bubble', 290); assert.deepEqual(await readable(), []);
  await point('[data-id=m2] .react'); assert.ok((await readable()).includes('☺'));
  await point('[data-id=m900] .photo'); assert.ok((await readable()).includes('picture'), 'photo');
});

await check('header, pinned message and contact card each show when pointed at', async () => {
  for (const [sel, text] of [['#who', 'Priya'], ['#pin', 'Pinned: the wifi password is h'], ['#info', 'Priya Sharma']]) { await point(sel); const r = await readable(); assert.ok(r.includes(text), `${sel}: ${r}`); assert.ok(!r.some((t) => /number|reports/.test(t))); }
});

await check('your draft shows while you write it, and hides when you leave the box; emoji and search are never blurred', async () => {
  await page.focus('#box'); await page.mouse.move(30, 700); await sleep(400); assert.deepEqual(await readable(), ['Replying to Priya', 'half-written secret']);
  await page.evaluate(() => document.activeElement.blur()); await sleep(300); assert.deepEqual(await readable(), []);
  assert.equal(await page.evaluate(() => { for (const s of ['#emoji', '#side input', '.nav']) for (let e = document.querySelector(s); e; e = e.parentElement) if (/blur/.test(getComputedStyle(e).filter)) return s; return 'clear'; }), 'clear');
});

await check('hidden from the very first frame, and new messages arrive hidden', async () => {
  await page.evaluateOnNewDocument(() => { window.seen = []; const look = () => { const e = document.querySelector('#pane-side [dir=auto]'); if (e) { const r = e.closest('.item'); seen.push(getComputedStyle(r).filter); } if (seen.length < 5) requestAnimationFrame(look); }; look(); });
  await go('normal'); assert.deepEqual(await page.evaluate(() => [...new Set(seen)]), ['blur(9px)']);
  assert.equal(await page.evaluate(() => { document.getElementById('list').insertAdjacentHTML('beforeend', msg(77)); return getComputedStyle(document.querySelector('[data-id=m77]').parentElement).filter; }), 'blur(9px)');
});

await check('if WhatsApp renames everything inside, it all stays hidden', async () => { await go('renamed'); assert.deepEqual(await readable(), []); await point('#who'); assert.ok((await readable()).includes('Priya'), 'and can still be pointed at'); });

await check('if the script were to fail, the CSS alone still hides everything', async () => {
  const p2 = await browser.newPage(); await p2.setBypassCSP(true); await p2.goto('about:blank'); await p2.setContent(pages.normal); await p2.addStyleTag({ content: readFileSync(`${import.meta.dirname}/../extension/shield.css`, 'utf8') }); await sleep(500);
  assert.deepEqual(await readable(p2), []); await p2.close(); await page.bringToFront();
});

await check('the icon switches it off and on, and a reload keeps your choice', async () => {
  await go('normal'); const ext = [...(await browser.extensions()).values()].find((e) => /Shield/.test(e.name));
  const worker = await (await browser.waitForTarget((t) => t.type() === 'service_worker')).worker();
  assert.equal(await worker.evaluate(async () => (await chrome.commands.getAll()).find((c) => c.name === 'toggle').shortcut), 'Alt+H');
  await page.bringToFront(); await page.triggerExtensionAction(ext); await sleep(500); assert.ok((await readable()).length > 20);
  await page.reload(); await sleep(500); assert.ok((await readable()).length > 20);
  await page.triggerExtensionAction(ext); await sleep(500); assert.deepEqual(await readable(), []);
});

await check('stays light on a big account (200 chats, 400 messages)', async () => {
  const cost = async () => { const a = (await page.metrics()).RecalcStyleDuration; for (let i = 0; i < 60; i++) { await page.mouse.move(200 + (i % 2) * 500, 120 + i * 9); await page.evaluate((i) => document.getElementById('list').insertAdjacentHTML('beforeend', msg(1000 + i)), i); } return (((await page.metrics()).RecalcStyleDuration - a) / 60) * 1000; };
  await go('busy'); const on = await cost(); await page.evaluate(() => (document.documentElement.dataset.shield = 'off')); const off = await cost();
  console.log(`   style work per mouse move + new message: ${on.toFixed(1)} ms with the shield, ${off.toFixed(1)} ms without`); assert.ok(on < 12, `${on} ms`);
});
await browser.close(); server.close(); rmSync(dir, { recursive: true });

const real = await launch([]), p = await real.newPage();
// (WhatsApp sometimes answers a test browser with an "update Chrome" page instead; that must be left alone too.)
await check("WhatsApp's real sign-in page is untouched (the QR code stays sharp)", async () => {
  await p.goto('https://web.whatsapp.com/', { waitUntil: 'domcontentloaded', timeout: 30000 }); await p.waitForFunction(() => /log in|update Chrome/i.test(document.body.innerText), { timeout: 25000 });
  assert.equal(await p.evaluate(() => [...document.querySelectorAll('*')].filter((e) => /blur/.test(getComputedStyle(e).filter)).length), 0);
});
await real.close();
console.log(`${passed} checks passed`);
