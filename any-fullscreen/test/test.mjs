// Runs the extension in a real browser window. Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave)
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import puppeteer from 'puppeteer-core';

const site = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>t</title><input id=i><script>addEventListener("keydown",e=>{if(e.key==="Escape"){e.stopPropagation();window.siteGotEsc=true}})</script>'); }).listen(0);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, defaultViewport: null, args: ['--window-size=1000,700'], enableExtensions: [`${import.meta.dirname}/../extension`] });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const worker = await (await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('background.js'))).worker();
const page = await browser.newPage(); await page.goto(`http://localhost:${site.address().port}`); await page.bringToFront();
const state = () => worker.evaluate(async () => (await chrome.windows.getLastFocused()).state);
const ext = [...(await browser.extensions()).values()].find((e) => e.name === 'Any Fullscreen');
// A real click on the icon: it runs the same code as the shortcut, and like a real key press it lets the extension into the page.
// (The shortcut itself can't be pressed from a test.)
const key = async () => { await page.triggerExtensionAction(ext); await sleep(900); };
const fakeKey = async () => { await worker.evaluate(async () => { const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); chrome.commands.onCommand.dispatch('toggle', tab); }); await sleep(900); };
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };

await check('the shortcut makes it fullscreen and Esc brings it back, even if the site uses Esc', async () => {
  assert.equal(await state(), 'normal'); await key(); assert.equal(await state(), 'fullscreen');
  await page.focus('#i'); await page.keyboard.press('Escape'); await sleep(900);
  assert.equal(await state(), 'normal'); assert.ok(await page.evaluate(() => window.siteGotEsc), 'the site still got its Esc');
});
await check('the shortcut again also brings it back, and a maximized window comes back maximized', async () => {
  await worker.evaluate(async () => chrome.windows.update((await chrome.windows.getLastFocused()).id, { state: 'maximized' })); await sleep(700);
  await key(); assert.equal(await state(), 'fullscreen'); await key(); assert.equal(await state(), 'maximized');
});
await check('Esc does nothing when not fullscreen, and a page that reloads still listens', async () => {
  await page.keyboard.press('Escape'); await sleep(500); assert.equal(await state(), 'maximized');
  await key(); await page.reload(); await sleep(500); await key(); await key(); // off and on again puts the listener in the new page
  await page.keyboard.press('Escape'); await sleep(900); assert.equal(await state(), 'maximized');
});
await check("the browser's own pages: shortcut only", async () => {
  await page.goto('chrome://version'); await key(); assert.equal(await state(), 'fullscreen'); await key(); assert.equal(await state(), 'maximized');
});
await check('the shortcut is wired to the same switch', async () => { await fakeKey(); assert.equal(await state(), 'fullscreen'); await fakeKey(); assert.equal(await state(), 'maximized'); });
console.log(`${passed} checks passed`);
await browser.close(); site.close();
