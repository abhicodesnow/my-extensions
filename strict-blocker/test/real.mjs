// Adult protection on real, ordinary pages: none of them should be blocked, and real SafeSearch should say strict. Needs internet.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, enableExtensions: [`${import.meta.dirname}/../extension`] });
const target = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'));
await (await target.worker()).evaluate(() => chrome.storage.local.set({ adult: true, adultSince: Date.now() }));
const open = async (url) => { const p = await browser.newPage(); await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 }).catch(() => {}); await new Promise((r) => setTimeout(r, 6000)); return p; };
const wiki = ['Sussex', 'Analysis', 'Human_reproduction', 'Sex', 'Sex_education', 'Breast_cancer', 'Operating_system', 'Michelangelo', 'Naked_mole-rat', 'Internet_censorship', 'Internet_filter', 'Censorship', 'Reddit', 'Breast', 'Nudity', 'David_(Michelangelo)', 'Breastfeeding', 'Venus_de_Milo'].map((t) => `https://en.wikipedia.org/wiki/${t}`);
let bad = 0;
try {
  await Promise.all([...wiki, 'https://www.youtube.com/watch?v=aqz-KE-bpKQ', 'https://github.com/torvalds/linux', 'https://www.bbc.com/news', 'https://stackoverflow.com/questions', 'https://leetcode.com/', 'https://www.bing.com/images/search?q=breast+cancer+awareness', 'https://www.bing.com/images/search?q=nude+lipstick', 'https://duckduckgo.com/?q=sex+education+syllabus'].map(async (url) => {
    const p = await open(url), ok = new URL(p.url()).host === new URL(url).host; if (!ok) bad++;
    const hidden = await p.evaluate(() => [...document.querySelectorAll('[strict-hide]')].map((i) => (i.alt || i.closest('a')?.pathname || '').slice(0, 60)));
    console.log(ok ? 'ok -' : 'BLOCKED -', url, hidden.length ? `(hidden pictures: ${hidden.join('; ')})` : '');
  }));
  const strict = async (url) => { const p = await open(url); return p.evaluate(() => document.body.innerText); };
  assert.match(await strict('https://duckduckgo.com/?q=operating+system'), /safe search: strict/i); console.log('ok - DuckDuckGo says strict');
  assert.match(await strict('https://www.bing.com/images/search?q=operating+system'), /safesearch:?\s*strict/i); console.log('ok - Bing says strict');
  assert.equal(bad, 0, 'ordinary pages were blocked');
} finally { await browser.close(); }
