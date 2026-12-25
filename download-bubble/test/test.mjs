// Runs the extension in a real browser and downloads files into a throwaway folder.
// Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave, PART=1|2 for one half). Needs ffmpeg.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';

const dir = mkdtempSync(`${process.env.TMPDIR || tmpdir()}/bubble-`);
execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=200x120', '-frames:v', '1', `${dir}/src.png`]);
const files = { '/photo.png': ['image/png', readFileSync(`${dir}/src.png`)], '/notes.zip': ['application/zip', Buffer.from('PK\x05\x06' + '\0'.repeat(18), 'binary')] };
// Unpacked extensions start with "Allow access to file URLs" on. Part 1 runs a copy that acts as if it were switched off
// (switching it really off restarts the extension, which a test browser doesn't bring back).
let extension = `${import.meta.dirname}/../extension`;
if (process.env.PART === '1') {
  cpSync(extension, `${dir}/ext`, { recursive: true });
  const js = readFileSync(`${dir}/ext/bubble.js`, 'utf8');
  writeFileSync(`${dir}/ext/bubble.js`, js.replace('await chrome.extension.isAllowedFileSchemeAccess()', 'false'));
  extension = `${dir}/ext`;
}
const site = createServer((q, r) => {
  const [type, body] = files[q.url] ?? [];
  if (body) { r.setHeader('content-type', type); r.setHeader('content-disposition', 'attachment'); return r.end(body); }
  r.setHeader('content-type', 'text/html');
  r.end('<body style="margin:0;height:700px"><p id=t>Some text you might select and copy.</p><a id=img href=/photo.png>picture</a> <a id=zip href=/notes.zip>zip</a>');
}).listen(0);
const origin = `http://localhost:${site.address().port}`;

const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, defaultViewport: { width: 1000, height: 700 }, enableExtensions: [extension] });
const cdp = await browser.target().createCDPSession();
await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: `${dir}/downloads`, eventsEnabled: true });
await browser.defaultBrowserContext().overridePermissions(origin, ['clipboard-read', 'clipboard-write', 'clipboard-sanitized-write']);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = (await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().includes('background.js'))).url().split('/')[2];
const extId = () => id; // the background sleeps after a restart, so remember the id now
const page = await browser.newPage();
const card = () => page.frames().find((f) => f.url().includes('bubble.html'));
const cardState = async () => { for (let i = 0; i < 30; i++) { const f = card(); const s = f && (await f.evaluate(() => globalThis.bubbleState?.()).catch(() => null)); if (s) return s; await sleep(150); } return null; };
const shown = () => page.evaluate(() => !!document.querySelector('download-bubble'));
async function download(which) { await page.bringToFront(); await page.waitForFunction(() => !document.querySelector('download-bubble'), { timeout: 8000 }); await page.click(`#${which}`); await page.waitForFunction(() => !!document.querySelector('download-bubble'), { timeout: 8000 }); return cardState(); }
const clip = () => page.evaluate(async () => {
  const [item] = await navigator.clipboard.read();
  if (item.types.includes('image/png')) { const b = await createImageBitmap(await item.getType('image/png')); return `png ${b.width}x${b.height}`; }
  return await (await item.getType('text/plain')).text();
});
const ctrlC = async () => { await page.keyboard.down('Control'); await page.keyboard.press('c'); await page.keyboard.up('Control'); await sleep(700); };
let passed = 0, n = 0;
const check = async (part, name, fn) => { n++; if (process.env.PART && +process.env.PART !== part) return; await fn(); passed++; console.log('ok -', name); };
await page.goto(origin);

await check(1, 'without file access: the card shows the file icon and says how to turn on picture previews', async () => {
  const s = await download('img');
  assert.equal(s.name, 'photo.png'); assert.ok(s.icon && !s.picture && s.tip, JSON.stringify(s));
});

await check(1, 'it closes by itself after 5 seconds', async () => {
  await page.mouse.move(100, 100); await sleep(5600);
  assert.equal(await shown(), false);
});

await check(1, 'a non-picture file: Ctrl+C copies where it was saved', async () => {
  const s = await download('zip'); assert.equal(s.name, 'notes.zip');
  await ctrlC();
  assert.match(await clip(), /\/downloads\/notes\.zip$/);
});

await check(1, "Ctrl+C with text selected copies your text, not the download", async () => {
  await download('zip');
  await page.evaluate(() => getSelection().selectAllChildren(document.getElementById('t')));
  await ctrlC();
  assert.equal(await clip(), 'Some text you might select and copy.');
  await page.evaluate(() => getSelection().removeAllRanges());
});

await check(2, 'with file access: a real thumbnail, and Ctrl+C puts the picture itself on the clipboard', async () => {
  const s = await download('img');
  assert.ok(s.picture && s.loaded && !s.icon && !s.tip, JSON.stringify(s));
  await ctrlC();
  assert.equal(await clip(), 'png 200x120');
});

await check(2, 'pointing at the card keeps it open; it closes 4 seconds after you move away', async () => {
  await download('img');
  await page.mouse.move(800, 640); await sleep(6500);
  assert.equal(await shown(), true, 'still there while pointed at');
  await page.mouse.move(100, 100); await sleep(3200);
  assert.equal(await shown(), true, 'still there 3 seconds after moving away');
  await sleep(1500);
  assert.equal(await shown(), false, 'gone after 4');
});

await check(2, "on pages where a card can't be shown, it opens from the toolbar icon instead", async () => {
  await page.goto('about:blank');
  await page.evaluate((url) => { const a = document.createElement('a'); a.href = url; a.download = ''; document.body.append(a); a.click(); }, `${origin}/notes.zip`).catch(() => {});
  const popup = await browser.waitForTarget((t) => t.url().includes('bubble.html') && t.url().includes('popup=1'), { timeout: 6000 }).catch(() => null);
  assert.ok(popup, 'the toolbar card opened');
});

await check(2, 'a website that embeds the card itself sees nothing', async () => {
  const p = await browser.newPage();
  await p.goto(`chrome-extension://${extId()}/bubble.html?id=1&token=made-up`); await sleep(500);
  assert.equal(await p.$eval('.name', (e) => e.textContent), 'That download is gone');
  await p.close();
});

console.log(`${passed} checks passed`);
await browser.close(); site.close(); rmSync(dir, { recursive: true });
