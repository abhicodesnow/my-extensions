// The sound stops when the last window closes, even if the browser lives on, and comes back with a new window. Usage: node close.mjs (CHROME=/snap/bin/brave for Brave)
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, enableExtensions: [`${import.meta.dirname}/../extension`], args: ['--mute-audio'] });
try {
  await nap(1000); const p = await b.newPage(); await p.goto('https://example.com').catch(() => {});
  const w = await (await b.waitForTarget((t) => t.type() === 'service_worker')).worker();
  const docs = () => w.evaluate(() => chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] }).then((x) => x.length));
  const becomes = async (n, what) => { for (let i = 0; i < 40; i++) { if (await docs() === n) return; await nap(100); } assert.fail(what); };
  await becomes(1, 'it plays with a window open');
  for (const t of await b.pages()) await t.close(); await becomes(0, 'it stops with the last window'); await nap(1500); assert.equal(await docs(), 0, 'and stays stopped');
  await w.evaluate(() => chrome.windows.create({ url: 'https://example.com' })); await becomes(1, 'it comes back with a new window'); console.log('ok');
} finally { await b.close(); }
