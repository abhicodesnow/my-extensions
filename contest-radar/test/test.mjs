// The extension with the real alarm script, whose sound and notifications are stand-ins. CHROME=/snap/bin/brave runs it in Brave.
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const here = import.meta.dirname, dir = mkdtempSync(`${process.env.TMPDIR || tmpdir()}/radar-`), PORT = 20000 + process.pid % 20000;
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, f, ms = 9000) => { for (const end = Date.now() + ms; ;) { const x = await f(); if (x) return x; if (Date.now() > end) throw new Error(`waited for: ${what}`); await nap(80); } };
let n = 0; const ok = (name) => { n++; console.log('ok', name); };
const log = () => (existsSync(`${dir}/log`) ? readFileSync(`${dir}/log`, 'utf8') : '');
for (const [name, body] of [['notify-send', ''], ['pw-play', 'exec sleep 1'], ['wpctl', 'echo "Volume: 0.80"'], ['gdbus', ''], ['systemd-run', '']]) { writeFileSync(`${dir}/${name}`, `#!/bin/bash\necho "${name} $*" >> ${dir}/log\n${body}\n`); chmodSync(`${dir}/${name}`, 0o755); }
const now = Math.floor(Date.now() / 1000), c = (id, site, name, start, mins) => ({ id, site, name, start: now + start, end: now + start + mins * 60, url: `https://codeforces.com/contests/${id}` });
mkdirSync(`${dir}/state`);
writeFileSync(`${dir}/state/state.json`, JSON.stringify({ checked: { cf: now, lc: now, cc: now }, contests: [c('cf-1', 'cf', 'Running Round', -3600, 150), c('lc-1', 'lc', 'Weekly Contest <b>1</b>', 3000, 90), c('cf-2', 'cf', 'Big Round', 2 * 86400 + 3 * 3600 + 30, 120)] }));
const start = () => spawn('python3', ['-B', '-c', `import sys; sys.path.insert(0, '${here}/../alarm'); import radar, os\nclass Box:\n    answer = None\n    def __init__(self, t, b): self.note('BOX ' + t)\n    def note(self, t): open('${dir}/log', 'a').write(t + '\\n')\n    def look(self): pass\n    def close(self): self.note('CLOSED')\nradar.Box = Box\nif len(sys.argv) < 2: radar.refresh = lambda: True\nradar.main()`], { env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, RADAR_DIR: `${dir}/state`, RADAR_PORT: PORT }, stdio: 'inherit' });
let script;
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, enableExtensions: [`${here}/../extension`, `${here}/../../extension-dock/extension`], args: [`--host-resolver-rules=MAP 127.0.0.1:38417 127.0.0.1:${PORT}`] });
try {
  const w = await (await b.waitForTarget((t) => t.type() === 'service_worker' && !t.url().includes('dolmcnid'))).worker(), base = w.url().replace('background.js', '');
  const text = () => w.evaluate(() => chrome.action.getBadgeText({}));
  await until('no script badge', async () => await text() === '!');
  let p = await b.newPage(); await p.setViewport({ width: 390, height: 540 }); await p.goto(`${base}popup.html`);
  await p.waitForSelector('#down:not([hidden])'); if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-down.png` }); ok('without the script it says so');
  script = start(); await p.waitForSelector('#list li');
  const rows = () => p.$$eval('#list li', (l) => l.map((x) => x.innerText.replace(/\s+/g, ' ')));
  const r = await rows(); console.log(r); assert.equal(r.length, 3); assert.match(r[0], /Running Round.*until/); assert.match(r[1], /Weekly Contest <b>1<\/b> LeetCode/); assert.match(r[2], /2d 3h$/);
  assert.match(await p.$eval('#next', (e) => e.innerText), /^50 min\s+until Weekly/); assert.equal(await text(), '50m'); ok('contests, countdown and badge');
  if (process.env.SHOT) { await p.screenshot({ path: `${process.env.SHOT}.png` }); await p.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'light' }]); await p.screenshot({ path: `${process.env.SHOT}-light.png` }); }
  await p.click('[aria-label^="Alarm for Weekly"]'); await until('off', async () => /until Big Round/.test(await p.$eval('#next', (e) => e.innerText))); assert.equal(await text(), '2d');
  await p.click('#cc'); await until('site saved', () => JSON.parse(readFileSync(`${dir}/state/state.json`)).sites.cc === false);
  await p.reload(); await p.waitForSelector('#list li'); assert.equal(await p.$eval('#cc', (e) => e.checked), false); assert.equal(await p.$eval('[aria-label^="Alarm for Weekly"]', (e) => e.ariaPressed), 'false'); ok('bells and sites are remembered');
  assert.ok(!log().includes('pw-play'), 'nothing rang yet');
  await p.click('[aria-label^="Alarm for Weekly"]'); await p.select('#minutes', '60'); // 50 minutes left, so it's due
  await until('it rings', () => /BOX Weekly Contest/.test(log()) && log().includes('pw-play')); await p.waitForSelector('#stop:not([hidden])'); ok('it rings when it is due');
  if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}-ring.png` });
  await p.click('#stop'); await p.waitForSelector('#stop[hidden]'); await until('closed', () => log().includes('CLOSED')); const rang = log().split('BOX').length; await nap(2600); assert.equal(log().split('BOX').length, rang); ok('stopped from the browser, and it stays stopped');
  await p.click('#test'); await until('test alarm', () => log().includes('Test alarm')); await p.waitForSelector('#stop:not([hidden])'); await p.click('#stop'); ok('test alarm');
  const web = await b.newPage(); await web.goto('https://example.com').catch(() => {});
  assert.equal(await web.evaluate((port) => fetch(`http://127.0.0.1:${port}/`, { method: 'POST', headers: { 'X-Contest-Radar': '1' }, body: '{"test":true}' }).then((x) => x.status, () => 'refused'), PORT), 'refused'); ok("a website can't use it");
  const dock = await (await b.waitForTarget((t) => t.type() === 'service_worker' && t.url().includes('dolmcnid'))).worker();
  assert.deepEqual(await dock.evaluate((id) => chrome.runtime.sendMessage(id, { dock: 'how' }), base.split('/')[2]), { how: 'open' }); ok('opens from the dock');
  script.kill(); await nap(300); script = start(); await nap(3000); assert.equal(log().split('BOX Weekly Contest').length, 2, "a restart doesn't ring again"); ok('restart');
  console.log(`${n} checks passed`);
} finally { script?.kill(); await b.close(); rmSync(dir, { recursive: true, force: true }); }
