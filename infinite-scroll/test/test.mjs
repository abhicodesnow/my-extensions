// Runs the extension in a real browser on made-up sites (and, with PART=3, a few real ones).
// Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave, PART=1|2|3 for one part)
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import puppeteer from 'puppeteer-core';
import { site } from './sites.mjs';

const hits = [];
const server = createServer((q, r) => {
  hits.push(q.url);
  if (q.url.startsWith('/img/')) { r.setHeader('content-type', 'image/gif'); return r.end(Buffer.from('R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=', 'base64')); }
  // /guarded refuses anything but a real visit (like a bot check); /denied also can't be framed.
  if (/^\/(guarded|denied)\?page=[2-9]/.test(q.url) && q.headers['sec-fetch-dest'] === 'empty') { r.statusCode = 403; return r.end('blocked'); }
  if (q.url.startsWith('/denied')) r.setHeader('x-frame-options', 'DENY');
  const html = site(q.url);
  r.setHeader('content-type', 'text/html; charset=utf-8'); r.statusCode = html ? 200 : 404; r.end(html ?? 'not found');
}).listen(0);
const origin = `http://localhost:${server.address().port}`;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, defaultViewport: { width: 1000, height: 800 }, enableExtensions: [process.env.EXT ?? `${import.meta.dirname}/../extension`] });
const worker = await (await browser.waitForTarget((t) => t.type() === 'service_worker')).worker();
const ext = [...(await browser.extensions()).values()].find((e) => e.name === 'Infinite Pages');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const page = await browser.newPage();
// Every blocked script load or inline handler, from any part of the page (the page's own and the extension's).
const errors = [];
page.on('console', (m) => /Content Security Policy|VIOLATION/.test(m.text()) && errors.push(m.text().slice(0, 200)));
await page.evaluateOnNewDocument(() => document.addEventListener('securitypolicyviolation', (e) => console.log('VIOLATION', e.violatedDirective, e.blockedURI), true));
const count = (sel) => page.$$eval(sel, (els) => els.length);
const labels = () => page.$$eval('[data-infinite-scroll]', (els) => els.map((e) => e.dataset.infiniteScroll).filter(Boolean));
const fetched = (re) => hits.filter((h) => re.test(h)).length;
async function toBottom(times = 8) { for (let i = 0; i < times; i++) { await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await sleep(400); } }
let passed = 0, n = 0;
const check = async (part, name, fn) => { n++; if (process.env.PART && +process.env.PART !== part) return; await fn(); passed++; console.log('ok -', name); };

await check(1, 'blog: "Older posts" pages join under the posts, one page ahead at a time, and stop at the last', async () => {
  hits.length = 0;
  await page.goto(`${origin}/blog/page/1`); await sleep(900);
  assert.equal(fetched(/blog\/page\/3/), 0, 'page 3 is not fetched before you scroll');
  assert.equal(fetched(/blog\/page\/2/), 1, 'page 2 is fetched because page 1 is short');
  await toBottom();
  assert.equal(await count('main#content > article.post'), 20);
  assert.deepEqual(await labels(), ['Page 2', 'Page 3', 'Page 4']);
  assert.equal(await count('header li'), 8, 'menu untouched');
  assert.equal(await count('nav.pagination'), 1, 'no extra page bars');
  assert.equal(fetched(/blog\/page\/5/), 0);
  assert.equal(await page.$eval('main#content > article.post:last-of-type a', (a) => a.href), `${origin}/post/4-4`, 'links point where they did on their own page');
});

await check(1, "forum: numbered pages (current one in bold) join into the same table, and the sidebar isn't mistaken for the list", async () => {
  await page.goto(`${origin}/forum`); await sleep(600); await toBottom();
  assert.equal(await count('table.topics tbody > tr:not([data-infinite-scroll])'), 100);
  assert.equal(await count('table.topics thead tr'), 1);
  assert.equal(await count('.sidebar li'), 40);
  assert.equal(await page.$eval('table.topics tbody > tr[data-infinite-scroll] td', (td) => td.colSpan), 1000);
});

await check(1, 'shop: <link rel=next>, a grid, lazy images load and keep their places in the grid', async () => {
  hits.length = 0;
  await page.goto(`${origin}/shop`); await sleep(600); await toBottom();
  assert.equal(await count('ul.products > li.product'), 36);
  const [img, link] = await page.$$eval('ul.products > li.product', (li) => [li[12].querySelector('img').src, li[12].querySelector('a').href]);
  assert.equal(img, `${origin}/img/2-0.png`);
  assert.equal(link, `${origin}/item/2-0`);
  assert.ok(fetched(/^\/img\/3-/) >= 1, 'images on joined pages really load');
  const [sep, grid] = await page.evaluate(() => [document.querySelector('[data-infinite-scroll]').getBoundingClientRect().width, document.querySelector('ul.products').getBoundingClientRect().width]);
  assert.ok(Math.abs(sep - grid) < 2, 'the "Page 2" line spans the whole grid');
});

await check(2, 'memory: after 25 pages only the pages near you are kept, and scrolling back brings them back', async () => {
  hits.length = 0;
  await page.goto(`${origin}/search?q=x`); await sleep(600);
  for (let i = 0; i < 200 && (await labels()).length < 26; i++) { await page.evaluate(() => scrollBy(0, 1600)); await sleep(120); }
  await sleep(500);
  const kept = await count('#results > div.result');
  assert.ok(fetched(/search/) >= 25, `fetched ${fetched(/search/)}`);
  assert.ok(kept < 120, `${kept} results in the page instead of ${fetched(/search/) * 10}`);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  assert.ok(height > fetched(/search/) * 10 * 140, 'packed pages keep their height, so the scroll bar stays honest');
  // Back to page 3: it comes back where it was.
  await page.evaluate(() => [...document.querySelectorAll('[data-infinite-scroll]')].find((e) => e.dataset.infiniteScroll === 'Page 3').scrollIntoView());
  await sleep(500);
  assert.equal(await count('a[href="/r/3-4"], a[href$="/r/3-4"]'), 1);
  const top = await page.$eval('a[href$="/r/3-4"]', (a) => a.getBoundingClientRect().top);
  assert.ok(top > 0 && top < 1700, `page 3 is on screen (${top})`);
});

await check(2, 'a single article with a "Next post" link, and a page without pages, are left alone', async () => {
  for (const path of ['/post', '/plain']) { await page.goto(`${origin}${path}`); await sleep(600); await toBottom(3); assert.equal(await count('[data-infinite-scroll]'), 0, path); }
});

await check(2, 'the icon turns it off for the site, remembered after a reload, and the badge counts pages', async () => {
  await page.goto(`${origin}/blog/page/1`); await sleep(700); await page.bringToFront();
  const badge = () => worker.evaluate(async () => chrome.action.getBadgeText({ tabId: (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id }));
  assert.equal(await badge(), '2');
  await page.triggerExtensionAction(ext); await sleep(300);
  assert.equal(await badge(), 'off');
  await page.reload(); await sleep(900); await toBottom(3);
  assert.equal(await count('[data-infinite-scroll]'), 0);
  await page.triggerExtensionAction(ext); await sleep(300); await toBottom(4);
  assert.equal(await count('[data-infinite-scroll]'), 3);
});

await check(4, 'a site whose results are drawn by scripts, that blocks fetches and tries to break out of frames: joined anyway, with its real page numbers', async () => {
  for (const path of ['/drawn', '/guarded']) {
    await page.goto(`${origin}${path}?page=2`); await sleep(1800);
    await toBottom(6);
    assert.equal(page.url(), `${origin}${path}?page=2`, 'the tab was not sent anywhere');
    const l = await labels();
    assert.equal(l[0], 'Page 3', `${path}: ${l}`);
    assert.ok(await count('#grid > div.card') >= 24, `${path}: ${await count('#grid > div.card')} cards`);
    assert.equal(await count('iframe'), 0, 'the hidden frame is gone');
  }
});

await check(4, 'Amazon-style: labelled page links work, and only result cards are joined (no extra "Related searches")', async () => {
  await page.goto(`${origin}/amz`); await sleep(700); await toBottom(6);
  assert.deepEqual(await labels(), ['Page 2', 'Page 3']);
  assert.equal(await count('a[href$="/dp/3-15"]'), 1, 'page 3 joined'); // page 2 may already be packed away by now
  assert.equal(await count('[data-component-type="s-related-searches"]'), 1);
  assert.equal(await count('.s-pagination-strip'), 1);
  const before = await page.$eval('[data-infinite-scroll="Page 2"]', (sep) => sep.previousElementSibling.getAttribute('data-component-type'));
  assert.equal(before, 's-search-result', 'page 2 starts right after the last result, not after "Need help?"');
  const [related, last] = await page.evaluate(() => [document.querySelector('[data-component-type="s-related-searches"]'), [...document.querySelectorAll('[data-component-type="s-search-result"]')].at(-1)].map((e) => e.getBoundingClientRect().top));
  assert.ok(related > last, 'the joined results come before "Related searches"');
  const title = await worker.evaluate(async () => chrome.action.getTitle({ tabId: (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0].id }));
  assert.match(title, /joined 2 pages, that was the last one/);
  assert.equal(await count('[data-component-type="s-search-result"] script'), 32, 'only page 1 keeps its own scripts (2 per card)');
  assert.deepEqual(errors, [], 'no errors in the page');
});

await check(4, 'cards full of scripts, preloads, frames and inline handlers: joined with no errors, text and links intact', async () => {
  errors.length = 0;
  await page.goto(`${origin}/risky`); await sleep(700); await toBottom(5); await sleep(800);
  assert.deepEqual(await labels(), ['Page 2', 'Page 3']);
  assert.equal(await count('#grid a[href$="/v/3-7"]'), 1, 'page 3 content is there');
  assert.deepEqual(errors, [], 'no blocked loads');
  const left = await page.evaluate(() => [...document.querySelectorAll('[data-infinite-scroll] ~ .card')].map((c) => c.querySelectorAll('script, iframe, object, link:not([rel=stylesheet]), noscript, template, [onclick], [onerror], [onload], [href^="javascript"]').length).reduce((a, b) => a + b, 0));
  assert.equal(left, 0, 'nothing that runs code was copied');
});

await check(4, 'a site that allows neither says why on the line', async () => {
  await page.goto(`${origin}/denied?page=1`); await sleep(1800); await toBottom(3); await sleep(2000);
  assert.match((await labels())[0], /^Open page 2 · the site (doesn't allow it|refused)/);
});

for (const [name, url, sel, per] of [
  ['books.toscrape.com', 'https://books.toscrape.com/catalogue/page-1.html', 'article.product_pod', 20],
  ['quotes.toscrape.com', 'https://quotes.toscrape.com/', 'div.quote', 10],
  ['Hacker News', 'https://news.ycombinator.com/news', 'tr.athing', 30],
]) {
  await check(3, `real site: ${name}`, async () => {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 }); await sleep(1500);
    for (let i = 0; i < 4; i++) { await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight)); await sleep(1500); }
    const items = await count(sel), seps = await labels();
    console.log(`   ${name}: ${items} items, ${seps.join(', ')}`);
    assert.ok(items >= per * 2 && seps[0] === 'Page 2', `${items} items`);
  });
}

console.log(`${passed} checks passed`);
await browser.close(); server.close();
