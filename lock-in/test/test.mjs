// Runs the extension on the real YouTube, signed out. Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave). Needs internet.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, defaultViewport: { width: 1400, height: 850 }, enableExtensions: [`${import.meta.dirname}/../extension`] });
const target = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'));
const worker = await target.worker();
const lock = (ms) => worker.evaluate((ms) => chrome.storage.local.set({ minutes: 25, until: Date.now() + ms }), ms);
const unlock = () => worker.evaluate(() => chrome.storage.local.remove('until'));
const badge = () => worker.evaluate(() => chrome.action.getBadgeText({}));
const page = await browser.newPage();
const seen = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1 && getComputedStyle(e).visibility !== 'hidden'; }).length, sel);
const covered = () => page.evaluate(() => !!document.querySelector('lock-in-cover'));
const open = async (path, sel) => { await page.goto(`https://www.youtube.com${path}`, { waitUntil: 'domcontentloaded' }); await page.waitForSelector(sel, { timeout: 25000 }); await sleep(1500); };
const shot = (name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };
const VIDEO = '/watch?v=aqz-KE-bpKQ', RECS = '#related a[href*="/watch"], #related a[href*="/shorts"]';

try {
  await check('no timer: YouTube is untouched', async () => {
    await open('/', 'ytd-masthead input[name=search_query]'); assert.equal(await covered(), false);
    await open(VIDEO, RECS); assert.ok(await seen(RECS) > 0, 'recommendations are there to hide');
  });

  await check('starting the timer hides recommendations in a tab that is already open; the video, title and comments stay', async () => {
    await lock(25 * 60000); await sleep(400);
    assert.equal(await seen(RECS), 0); assert.equal(await seen('ytd-reel-shelf-renderer'), 0);
    assert.equal(await seen('#movie_player video'), 1); assert.ok(await seen('ytd-watch-metadata h1') > 0); assert.ok(await seen('ytd-comments') > 0);
    assert.equal(await covered(), false); assert.equal(await badge(), '25'); await shot('watch');
  });

  await check('feeds and Shorts are covered, and the search bar still works', async () => {
    for (const p of ['/shorts/', '/feed/subscriptions', '/']) { await page.goto(`https://www.youtube.com${p}`, { waitUntil: 'domcontentloaded' }); await sleep(1500); assert.ok(await covered(), p); assert.equal(await seen('ytd-page-manager'), 0, p); }
    await page.waitForSelector('ytd-masthead input[name=search_query]'); await sleep(1500); await shot('home');
    const box = await page.evaluate(() => { const r = document.querySelector('ytd-masthead input[name=search_query]').getBoundingClientRect(); return { x: r.x + 30, y: r.y + r.height / 2 }; });
    await page.mouse.click(box.x, box.y); await page.keyboard.type('operating systems lecture'); await page.keyboard.press('Enter');
    await page.waitForSelector('ytd-search ytd-video-renderer', { timeout: 20000 }); await sleep(1500);
    assert.equal(await covered(), false); assert.ok(await seen('ytd-search ytd-video-renderer') > 3, 'results show'); await shot('search');
    assert.equal(await seen('ytd-search a[href^="/shorts/"]'), 0, 'no Shorts among them');
  });

  await check('clicking a result opens the video without its recommendations; the logo leads back to the cover', async () => {
    await page.evaluate(() => document.querySelector('ytd-search ytd-video-renderer a#video-title').click());
    await page.waitForFunction(() => location.pathname === '/watch'); await sleep(3500);
    assert.equal(await covered(), false); assert.equal(await seen(RECS), 0); assert.equal(await seen('#movie_player video'), 1);
    await page.evaluate(() => document.querySelector('ytd-masthead a#logo').click());
    await page.waitForFunction(() => location.pathname === '/'); await sleep(300); assert.ok(await covered());
  });

  await check('a course playlist keeps its list of lectures', async () => {
    await open('/watch?v=HtSuA80QTyo&list=PLUl4u3cNGP61Oq3tWYp6V_F-5jb5L2iHb', 'ytd-playlist-panel-video-renderer');
    assert.ok(await seen('ytd-playlist-panel-video-renderer') > 3); assert.equal(await seen(RECS), 0);
  });

  await check("when a video ends, YouTube doesn't move on to a recommended one", async () => {
    await open('/watch?v=jNQXAC9IVRw', '.ytp-autonav-toggle-button'); // 19 seconds long
    await page.evaluate(() => { const v = document.querySelector('video'); v.muted = true; v.play().catch(() => {}); }); await sleep(1500);
    await page.evaluate(() => document.querySelector('#movie_player').seekTo(15, true));
    await page.waitForFunction(() => document.querySelector('video').ended, { timeout: 15000 }); await sleep(11000); // unlocked, it moves on after about 8
    assert.equal(await page.evaluate(() => new URLSearchParams(location.search).get('v')), 'jNQXAC9IVRw');
  });

  await check('when time is up everything comes back by itself', async () => {
    await open(VIDEO, 'ytd-watch-metadata h1'); await page.waitForSelector(RECS); await lock(2500); await sleep(600); assert.equal(await seen(RECS), 0);
    await sleep(3000); assert.ok(await seen(RECS) > 0);
    for (let i = 0; i < 20 && await badge(); i++) await sleep(500);
    assert.equal(await badge(), ''); assert.equal((await worker.evaluate(() => chrome.storage.local.get('until'))).until, undefined);
  });

  await unlock();
  console.log(`${passed} checks passed`);
} finally { await browser.close(); }
