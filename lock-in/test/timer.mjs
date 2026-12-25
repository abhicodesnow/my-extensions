// The on-screen timer, the block list and the congrats message, on small test sites. Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import puppeteer from 'puppeteer-core';

const { cleanEntry, blockedBy, clock } = new Function(`${readFileSync(`${import.meta.dirname}/../extension/shared.js`, 'utf8')}; return { cleanEntry, blockedBy, clock };`)();
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };

await check('what counts as blocked', () => {
  assert.equal(cleanEntry(' https://www.Reddit.com/r/memes/ '), 'reddit.com/r/memes');
  for (const bad of ['', 'x', 'ab', '...', '.com', 'x.']) assert.equal(cleanEntry(bad), '', bad);
  const hit = (entry, url, title = '') => !!blockedBy([entry], url, title);
  assert.ok(hit('x.com', 'https://x.com/home')); assert.ok(!hit('x.com', 'https://netflix.com/')); assert.ok(!hit('x.com', 'https://a.com/?u=x.com'));
  assert.ok(hit('reddit.com', 'https://old.reddit.com/r/a')); assert.ok(hit('reddit.com/r/memes', 'https://www.reddit.com/r/memes/top')); assert.ok(!hit('reddit.com/r/memes', 'https://www.reddit.com/r/learnpython'));
  assert.ok(hit('cric', 'https://www.espncricinfo.com/')); assert.ok(hit('cricket', 'https://a.com/', 'Live Cricket score')); assert.ok(hit('web series', 'https://a.com/best-web-series')); assert.ok(hit('web series', 'https://a.com/?q=web+series'));
  assert.ok(!hit('art', 'https://a.com/start', 'How to start')); assert.ok(hit('क्रिकेट', 'https://a.com/', 'आज क्रिकेट')); assert.ok(!hit('cricket', 'file:///home/cricket.pdf')); assert.ok(!hit('cricket', 'https://a.com/%E0%A4%A'));
  assert.equal(clock(3600000), '1:00:00'); assert.equal(clock(59001), '1:00');
});

const site = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(`<!doctype html><title>${q.headers.host}</title><body style="margin:0;height:3000px"><h1>Page</h1><textarea></textarea><div id=box style="width:400px;height:200px;background:#247"></div>`); }).listen(0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, defaultViewport: { width: 1000, height: 650 }, args: [`--host-resolver-rules=MAP *.test 127.0.0.1:${site.address().port}`], enableExtensions: [`${import.meta.dirname}/../extension`] });
const getWorker = async () => (await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'))).worker();
let worker = await getWorker();
const id = new URL(worker.url()).host;
const set = (o) => worker.evaluate((o) => chrome.storage.local.set(o), o), get = (k) => worker.evaluate((k) => chrome.storage.local.get(k).then((s) => s[k]), k);
const lock = (ms, more = {}) => set({ minutes: 25, until: Date.now() + ms, ...more });
const showing = (p) => p.evaluate(() => { const h = document.querySelectorAll('lock-in-timer'); return h.length > 1 ? 'twice' : h[0]?.matches(':popover-open') && h[0].getBoundingClientRect().width > 500 ? h[0].dataset.showing : ''; });
const shot = (p, name) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
const pageAt = async (url) => { const p = await browser.newPage(); await p.goto(url); await sleep(300); return p; };

try {
  const page = await pageAt('http://study.test/');
  await check('the timer appears on an open page, and stays whatever the page does to it', async () => {
    assert.equal(await showing(page), ''); await lock(20 * 60000, { goal: 'Finish OS unit 3' }); await sleep(400); assert.equal(await showing(page), 'timer'); await shot(page, 'timer');
    for (const attack of ["h.remove()", "h.hidePopover()", "h.style.cssText = 'display: none !important'", "h.removeAttribute('popover')", "document.head.insertAdjacentHTML('beforeend', '<style>lock-in-timer { display: none !important; opacity: 0 !important }</style>')"]) {
      await page.evaluate((a) => new Function('h', a)(document.querySelector('lock-in-timer')), attack); await sleep(700); assert.equal(await showing(page), 'timer', attack);
    }
    await page.keyboard.press('Escape'); await sleep(100); assert.equal(await showing(page), 'timer');
    await page.reload(); await sleep(400); assert.equal(await showing(page), 'timer');
  });

  await check('it drags to another corner, and stays on top in fullscreen', async () => {
    await page.mouse.move(930, 40); await page.mouse.down(); await page.mouse.move(500, 400, { steps: 4 }); await page.mouse.move(90, 600, { steps: 4 }); await page.mouse.up(); await sleep(300);
    assert.equal(await get('corner'), 'bottom-left');
    await page.evaluate(() => document.querySelector('#box').requestFullscreen()); await sleep(500); assert.equal(await showing(page), 'timer');
    assert.equal(await page.evaluate(() => document.elementFromPoint(40, innerHeight - 40)?.tagName), 'LOCK-IN-TIMER'); await shot(page, 'fullscreen');
    await page.evaluate(() => document.exitFullscreen()); await sleep(300);
  });

  await check('blocked sites and words are covered, also when added while locked in; what you typed is still there afterwards', async () => {
    const insta = await pageAt('http://www.instagram.test/'); await insta.type('textarea', 'half a message'); assert.equal(await showing(insta), 'timer');
    await set({ blocked: ['instagram.test', 'cricket'] }); await sleep(300); assert.equal(await showing(insta), 'blocked'); await shot(insta, 'blocked');
    assert.equal(await insta.evaluate(() => document.elementFromPoint(300, 60).tagName), 'LOCK-IN-TIMER');
    await insta.keyboard.type('x'); assert.equal(await insta.$eval('textarea', (t) => t.value), 'half a message', 'typing no longer reaches the page');
    await page.bringToFront(); assert.equal(await showing(page), 'timer');
    await page.evaluate(() => { document.title = 'Cricket highlights'; }); await sleep(700); assert.equal(await showing(page), 'blocked');
    await page.evaluate(() => { document.title = 'Notes'; }); await sleep(700); assert.equal(await showing(page), 'timer');
    await worker.evaluate(() => chrome.storage.local.remove('until')); await sleep(400);
    assert.equal(await showing(insta), ''); assert.equal(await insta.evaluate(() => getComputedStyle(document.body).visibility), 'visible'); assert.equal(await showing(page), '', 'ended early: no congrats');
    assert.equal(await get('today'), undefined); await insta.close();
  });

  await check('when time is up: congrats once, in every tab, closed together', async () => {
    const other = await pageAt('http://other.test/'); await page.bringToFront();
    await lock(1500, { minutes: 25 }); await sleep(3500); assert.equal(await showing(page), 'done'); assert.equal(await showing(other), 'done'); await shot(page, 'done');
    const today = await get('today'); assert.equal(today.sessions, 1); assert.equal(today.total, 25);
    await page.mouse.click(500, 381); await sleep(300); // Close
    assert.equal(await showing(page), ''); assert.equal(await showing(other), ''); await other.close();
  });

  await check('popup: goal, block list (add only while locked in), end early', async () => {
    const pop = await browser.newPage(); await pop.setViewport({ width: 310, height: 520 }); await pop.goto(`chrome-extension://${id}/popup.html`); await sleep(300);
    await pop.type('#entry', 'x'); await pop.keyboard.press('Enter'); await sleep(100); assert.equal(await pop.$eval('#bad', (e) => e.hidden), false);
    await pop.$eval('#entry', (e) => { e.value = ''; }); await pop.type('#entry', 'https://www.Twitch.tv/'); await pop.keyboard.press('Enter'); await sleep(200); assert.ok((await get('blocked')).includes('twitch.tv'));
    await pop.click('#usual'); await sleep(200); assert.equal((await get('blocked')).filter((b) => b === 'twitch.tv').length, 1);
    if (process.env.SHOTS) await pop.screenshot({ path: `${process.env.SHOTS}/popup2.png` });
    await pop.click('li button'); await sleep(200); assert.ok(!(await get('blocked')).includes('instagram.test'));
    await pop.type('#goal', 'DSA'); await pop.click('[data-min="50"]'); await sleep(400); assert.equal(await get('goal'), 'DSA'); assert.equal(await showing(page), 'timer');
    assert.equal(await pop.$eval('li button', (b) => getComputedStyle(b).display), 'none'); if (process.env.SHOTS) await pop.screenshot({ path: `${process.env.SHOTS}/popup2-on.png` });
    await pop.click('#stop'); await sleep(300); assert.equal(await showing(page), ''); await pop.close();
  });

  await check('reloading the extension: open tabs get the new timer without a refresh, and only one', async () => {
    await lock(20 * 60000); await sleep(300);
    const ext = await pageAt('chrome://extensions'); // the same as the reload arrow there, with Developer mode on
    await ext.evaluate(() => chrome.developerPrivate.updateProfileConfiguration({ inDeveloperMode: true }));
    await ext.evaluate((id) => { chrome.developerPrivate.reload(id, { failQuietly: true }); }, id); await sleep(2500); await page.bringToFront(); await sleep(700);
    assert.equal(await showing(page), 'timer');
  });
  console.log(`${passed} checks passed`);
} finally { await browser.close(); site.close(); }
