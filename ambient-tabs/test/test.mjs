// Runs the extension in a real browser. Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave, PART=1|2|3 for one part)
// Audio goes to a null device, so nothing plays on your speakers.
import assert from 'node:assert/strict';
import { createServer } from 'node:https';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';

// A 1-second tone, used as a music file and as a tab playing sound.
const sr = 8000, wav = Buffer.alloc(44 + sr * 2);
wav.write('RIFF', 0); wav.writeUInt32LE(36 + sr * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
wav.writeUInt32LE(sr, 24); wav.writeUInt32LE(sr * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(sr * 2, 40);
for (let i = 0; i < sr; i++) wav.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 440 * i) / sr)), 44 + i * 2);

// A copy of the extension with one music file in music/coding, without your own songs.
const dir = mkdtempSync(`${process.env.TMPDIR || tmpdir()}/ambient-`);
cpSync(`${import.meta.dirname}/..`, dir, { recursive: true, filter: (p) => !p.includes('node_modules') && !/\/music\/.*\.(mp3|m4a|ogg|opus|wav|flac|webm)$/i.test(p) });
writeFileSync(`${dir}/extension/music/coding/tone.wav`, wav);
execFileSync(`${dir}/update-files.sh`);
// Some of these sites must be https in every browser (HSTS), so the test site uses a throwaway certificate.
execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-subj', '/CN=test', '-days', '1', '-keyout', `${dir}/key.pem`, '-out', `${dir}/cert.pem`], { stdio: 'ignore' });

const site = createServer({ key: readFileSync(`${dir}/key.pem`), cert: readFileSync(`${dir}/cert.pem`) }, (q, r) => {
  if (q.url === '/tone.wav') { r.setHeader('content-type', 'audio/wav'); return r.end(wav); }
  r.setHeader('content-type', 'text/html');
  r.end(q.url === '/sound' ? '<audio src="/tone.wav" loop autoplay></audio>' : `<title>${q.headers.host}</title>`);
}).listen(0);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, defaultViewport: null, acceptInsecureCerts: true,
  ignoreDefaultArgs: ['--mute-audio'], env: { ...process.env, PULSE_SERVER: 'unix:/nonexistent' }, // a muted browser never marks tabs as playing
  args: ['--alsa-output-device=null', `--host-resolver-rules=MAP * 127.0.0.1:${site.address().port}`, '--autoplay-policy=no-user-gesture-required', '--window-size=1000,700'],
  enableExtensions: [`${dir}/extension`],
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const worker = await (await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('background.js'))).worker();
const ext = [...(await browser.extensions()).values()].find((e) => e.name === 'Ambient Tabs');
const offscreen = () => browser.targets().find((t) => t.url().endsWith('/offscreen.html'));
async function debug() {
  const t = offscreen() ?? (await browser.waitForTarget((t) => t.url().endsWith('/offscreen.html'), { timeout: 5000 }));
  return (await t.asPage()).evaluate('debug()');
}
// Waits for the fades to finish.
async function settled() {
  let a = await debug();
  for (let i = 0; i < 30; i++) { await sleep(250); const b = await debug(); if (JSON.stringify([a.levels, a.duck]) === JSON.stringify([b.levels, b.duck])) return b; a = b; }
  return a;
}
const inOffscreen = async (expression) => (await offscreen().asPage()).evaluate(expression);
const page = await browser.newPage();
const go = async (url) => { await page.goto(url); await page.bringToFront(); await sleep(2600); }; // fades take 2 s
const on = (levels) => Object.keys(levels).filter((k) => levels[k] > 0).sort();
let passed = 0;
let n = 0;
const check = async (name, fn) => { if (process.env.PART && Math.ceil(++n / 3) !== +process.env.PART) return; await fn(); passed++; console.log('ok -', name); };

await check('a coding site plays rain, brown noise and the coding music, and sound really comes out', async () => {
  await go('https://github.com/a/b');
  const d = await settled();
  assert.equal(d.ctx, 'running');
  assert.deepEqual(on(d.levels), ['brown', 'music/coding', 'rain']);
  assert.equal(d.levels.rain, 0.303); // slider 55 -> 0.55²
  await sleep(300); assert.ok((await debug()).level > 0.005, 'audible output');
});

await check('the popup names the soundscape and the song, and choosing another one for this site works', async () => {
  await page.triggerExtensionAction(ext);
  const popup = await (await browser.waitForTarget((t) => t.url().endsWith('popup.html'))).asPage();
  await sleep(800);
  assert.equal(await popup.$eval('#name', (e) => e.textContent), 'Coding & debugging');
  assert.equal(await popup.$eval('#site', (e) => e.textContent), 'github.com');
  assert.equal(await popup.$eval('#now', (e) => e.textContent), 'Playing: tone.wav');
  assert.equal(await popup.$eval('#missing', (e) => e.textContent), '');
  await popup.select('#pick', 'reading'); await sleep(2600);
  assert.deepEqual(on((await settled()).levels), ['fire', 'music/reading', 'sounds/library']);
  assert.match(await popup.$eval('#missing', (e) => e.textContent), /extension\/sounds\/library, extension\/music\/reading/);
  // Moving a slider is heard at once.
  await popup.$eval('input[aria-label="Crackling fire"]', (e) => { e.value = 100; e.dispatchEvent(new Event('input')); }); await sleep(2600);
  assert.equal((await settled()).levels.fire, 1);
  await popup.close();
  await worker.evaluate(() => chrome.storage.local.clear()); await sleep(2600);
  assert.deepEqual(on((await settled()).levels), ['brown', 'music/coding', 'rain']);
});

await check('video sites are silent, and a new tab plays wind and waves', async () => {
  await go('https://www.youtube.com/watch?v=1');
  assert.deepEqual(on((await settled()).levels), []);
  await go('about:blank');
  assert.deepEqual(on((await settled()).levels), ['music/idle', 'ocean', 'wind']);
});

await check('any tab playing sound fades the ambience out, and it comes back after the sound stops', async () => {
  await go('https://github.com/');
  const noisy = await browser.newPage(); await noisy.goto('https://example.com/sound');
  await page.bringToFront(); await sleep(3500);
  assert.equal((await settled()).duck, 0);
  await noisy.close(); await sleep(7500); // a few seconds for "audible" to clear, 3 s wait, 2 s fade
  assert.equal((await settled()).duck, 1);
});

await check('doomscrolling: the clock tick is quiet at first and 3x louder after 20 minutes', async () => {
  await go('https://www.youtube.com/shorts/abc');
  assert.equal((await settled()).levels.tick, 0.063);
  await worker.evaluate(() => chrome.storage.session.set({ doom: { since: Date.now() - 25 * 60e3 } }));
  await worker.evaluate(() => chrome.storage.local.set({ volume: 61 })); await sleep(2600);
  assert.equal((await settled()).levels.tick, 0.188);
});

await check('after 9 PM the coffee shop becomes rain', async () => {
  await go('https://mail.google.com/');
  assert.deepEqual(on((await settled()).levels), ['music/admin', 'sounds/cafe']);
  await inOffscreen('Date.prototype.getHours = () => 22');
  await go('https://calendar.google.com/');
  assert.deepEqual(on((await settled()).levels), ['music/admin', 'rain']);
});

await check('mute stops the audio page entirely, unmute brings it back', async () => {
  await go('https://mail.google.com/');
  await worker.evaluate(() => chrome.storage.local.set({ muted: true })); await sleep(800);
  assert.equal(offscreen(), undefined);
  await worker.evaluate(() => chrome.storage.local.set({ muted: false })); await sleep(2600);
  assert.ok((await settled()).levels['sounds/cafe'] > 0);
});

await check('settings page: every soundscape is listed and a wrong rule is refused', async () => {
  const opts = await browser.newPage(); await opts.goto(`chrome-extension://${ext.id}/options.html`); await sleep(500);
  assert.equal(await opts.$$eval('.card', (c) => c.length), 10);
  assert.match(await opts.$eval('#files', (e) => e.textContent), /music\/coding1 file/);
  await opts.$eval('#rules', (e) => { e.value = 'github.com writing\nnonsense'; }); await opts.click('#save');
  assert.match(await opts.$eval('#error', (e) => e.textContent), /line 2/);
  await opts.$eval('#rules', (e) => { e.value = 'github.com writing'; }); await opts.click('#save'); await sleep(300);
  assert.deepEqual(await worker.evaluate(async () => (await chrome.storage.local.get('rules')).rules), [['github.com', 'writing']]);
  await opts.click('#add'); await sleep(300); assert.equal(await opts.$$eval('.card', (c) => c.length), 11);
  await opts.$$eval('.card button', (b) => b.at(-1).click()); await sleep(300); assert.equal(await opts.$$eval('.card', (c) => c.length), 10);
  await opts.close();
});

console.log(`${passed} checks passed`);
await browser.close(); site.close(); rmSync(dir, { recursive: true });
