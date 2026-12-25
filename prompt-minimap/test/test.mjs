// Runs the extension in a real browser on stand-ins for the three sites. REAL=<shared chat address> tries a real public one instead.
// Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave, PART=1|2|3 for one part)
import assert from 'node:assert/strict';
import { createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import { chats } from './chats.mjs';

const dir = mkdtempSync(`${process.env.TMPDIR || tmpdir()}/minimap-`);
execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-subj', '/CN=test', '-days', '1', '-keyout', `${dir}/k`, '-out', `${dir}/c`], { stdio: 'ignore' });
const server = createServer({ key: readFileSync(`${dir}/k`), cert: readFileSync(`${dir}/c`) }, (q, r) => {
  const html = chats[q.headers.host + q.url.split('?')[0]];
  r.setHeader('content-type', 'text/html; charset=utf-8');
  // Security rules like Google's: no innerHTML from scripts.
  if (/gemini/.test(q.headers.host)) r.setHeader('content-security-policy', "require-trusted-types-for 'script'; trusted-types 'none'");
  r.end(html ?? '<title>none</title>');
}).listen(0);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, acceptInsecureCerts: true, defaultViewport: { width: 1200, height: 800 },
  args: [`--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}`], enableExtensions: [process.env.EXT ?? `${import.meta.dirname}/../extension`] });
const page = await browser.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/favicon|404/.test(m.text()) && errors.push(m.text()));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const go = async (address) => { await page.goto(`https://${address}`); await sleep(1600); };
const state = () => page.evaluate(() => {
  const h = document.querySelector('prompt-minimap'), r = h?.shadowRoot; if (!h || h.style.display === 'none') return { shown: false };
  return { shown: true, open: r.querySelector('.box').classList.contains('open'), texts: [...r.querySelectorAll('li p')].map((p) => p.textContent), on: [...r.querySelectorAll('li button')].findIndex((b) => b.classList.contains('on')) + 1,
    ticks: r.querySelectorAll('.rail i').length, find: r.querySelector('.find').hidden ? null : r.querySelector('.find').textContent, count: r.querySelector('small').textContent };
});
const rail = async () => { const b = await page.evaluate(() => { const r = document.querySelector('prompt-minimap').shadowRoot.querySelector('.rail').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }); await page.mouse.move(b.x, b.y); await sleep(350); };
const click = async (sel, n = 0) => { const b = await page.evaluate((sel, n) => { const e = document.querySelector('prompt-minimap').shadowRoot.querySelectorAll(sel)[n]; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel, n); await page.mouse.click(b.x, b.y); };
const settle = async () => { let a = ''; for (let i = 0; i < 40; i++) { await sleep(250); const b = await page.evaluate(() => document.querySelector('.chat').scrollTop); if (b === a) return; a = b; } };
// Clicks the nth prompt and says how far below the top of the chat that very message ends up.
const jump = async (n, sel) => { await click('li button', n - 1); await sleep(900); await settle(); return page.evaluate((sel) => { const e = document.querySelector(sel); return e ? Math.round(e.getBoundingClientRect().top) : null; }, sel); };
const sweep = async () => { await rail(); assert.equal((await state()).find, 'Find earlier prompts'); const t = Date.now(); await click('.find'); await page.waitForFunction(() => { const f = document.querySelector('prompt-minimap').shadowRoot.querySelector('.find'); return f.hidden; }, { timeout: 45000 }); await sleep(400); return Date.now() - t; };
const wanted = (name, n) => [...Array(n)].map((_, i) => ((i + 1) % 7 ? `${name} question ${i + 1}` : 'continue'));
const near = (y, what) => assert.ok(y !== null && y > 40 && y < 160, `${what}: ${y}`);
let passed = 0;
const check = async (part, name, fn) => { if (process.env.PART && +process.env.PART !== part) return; await fn(); passed++; console.log('ok -', name); };

for (const [part, label, address] of [[1, 'ChatGPT', 'chatgpt.com/c/first-chat-111'], [2, 'ChatGPT, scrolling from the bottom up', 'chatgpt.com/c/reverse-chat-333']]) {
  await check(part, `${label}: 60 prompts, though the page only holds a few; the sweep finds all, in order, and returns you`, async () => {
    await go(address);
    const s = await state(); assert.ok(s.shown && s.texts.length < 12, `${s.texts.length} at first`); assert.match(s.count, /\+$/); assert.equal(s.on, s.texts.length);
    const before = await page.evaluate(() => document.querySelector('.chat').scrollTop);
    const ms = await sweep(); const t = await state();
    assert.deepEqual(t.texts, wanted('gpt', 60)); assert.equal(t.on, 60); assert.equal(t.ticks, 60);
    const c = await page.evaluate(() => { const c = document.querySelector('.chat'); return { top: c.scrollTop, end: c.scrollHeight - c.clientHeight }; });
    assert.ok(Math.abs(Math.abs(c.top) - (before <= 0 ? 0 : c.end)) < 5, `back at the end ${JSON.stringify(c)}`); console.log(`   swept in ${(ms / 1000).toFixed(1)} s`);
  });
  await check(part, `${label}: jumping to prompts that aren't on the page, both ways, lands on exactly the right one`, async () => {
    for (const n of [3, 58, 14, 1, 35, 21]) { { const y = await jump(n, `[data-message-id="gpt-${n}"]`); if (n === 1) assert.ok(y !== null && y >= 0 && y < 160, `prompt 1: ${y}`); else near(y, `prompt ${n}`); } if (n !== 1) assert.equal((await state()).on, n, 'highlighted'); } // 14, 21 and 35 are all "continue"
  });
}

await check(1, 'the list survives a reload, and another chat gets its own list without mixing', async () => {
  await page.reload(); await sleep(1000); assert.equal((await state()).texts.length, 60);
  await page.evaluate(() => open2()); await sleep(800); assert.equal((await state()).shown, false, 'the old chat is not listed under the new one');
  await sleep(1800); await page.evaluate(() => (document.querySelector('.chat').scrollTop = 0)); await sleep(500);
  const s = await state(); assert.ok(s.texts.length && s.texts.every((t) => /^other|continue/.test(t)), s.texts.join());
});

await check(2, 'a new prompt is added, and editing one drops the prompts that came after it', async () => {
  await page.evaluate(() => ask('a brand new question')); await sleep(900);
  let s = await state(); assert.equal(s.texts.length, 61); assert.equal(s.texts.at(-1), 'a brand new question');
  await page.evaluate(() => edit(40, 'edited question 41')); await sleep(900);
  s = await state(); assert.equal(s.texts.length, 41); assert.equal(s.texts.at(-1), 'edited question 41');
});

await check(3, 'Claude: rows removed completely; finds all 50 and jumps to them', async () => {
  await go('claude.ai/chat/claude-chat-555'); assert.ok((await state()).texts.length < 12);
  await sweep(); assert.deepEqual((await state()).texts, wanted('claude', 50));
  for (const n of [2, 47, 14, 28]) near(await jump(n, `[data-index="${(n - 1) * 2}"] [data-testid="user-message"]`), `prompt ${n}`);
});

await check(3, 'Gemini: older messages that load only at the top are found too ("You said" is left out), under its strict security rules', async () => {
  await go('gemini.google.com/app/gemini-chat-666'); assert.equal((await state()).texts.length, 10);
  await sweep(); assert.deepEqual((await state()).texts, wanted('gem', 35));
  for (const n of [1, 30, 14]) { const y = await jump(n, `#cgem${n}f0 user-query`); if (n > 1) near(y, `prompt ${n}`); }
});

await check(3, "ChatGPT's newer page: everything is there at once, so no sweep is offered", async () => {
  await go('chatgpt.com/share/newer-page-444'); const s = await state(); assert.deepEqual(s.texts, wanted('list', 9)); assert.equal(s.find, null);
});

await check(3, 'opens when pointed at, closes when you leave, stays when pinned; your own scrolling stops a sweep', async () => {
  await page.mouse.move(500, 400); await sleep(600); assert.equal((await state()).open, false);
  await rail(); assert.equal((await state()).open, true);
  await click('.pin'); await page.mouse.move(500, 400); await sleep(600); assert.equal((await state()).open, true);
  await page.reload(); await sleep(900); assert.equal((await state()).open, true, 'still pinned after a reload'); await click('.pin'); await page.mouse.move(500, 400); await sleep(600);
  await go('chatgpt.com/c/first-chat-111'); await rail(); await click('.find'); await sleep(700); await page.mouse.move(500, 400); await page.mouse.wheel({ deltaY: 100 }); await sleep(600);
  const s = await state(); assert.equal(s.find, 'Find earlier prompts', 'stopped, and can be started again'); assert.ok(s.texts.length < 60);
});

assert.deepEqual(errors, [], 'no errors on the pages');
console.log(`${passed} checks passed`);
await browser.close(); server.close(); rmSync(dir, { recursive: true });
