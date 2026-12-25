// Runs the extension on stand-in sites (every address leads to a small local server). Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave). Needs openssl.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';

const EXT = `${import.meta.dirname}/../extension`;
const { cleanEntry, cleanRedirect, reasonFor, explicitPicture } = new Function(`${readFileSync(`${EXT}/shared.js`, 'utf8')}; return { cleanEntry, cleanRedirect, reasonFor, explicitPicture };`)();
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };

await check('your list: sites and words', () => {
  assert.equal(cleanEntry(' https://www.Reddit.com/r/memes/ '), 'reddit.com/r/memes');
  for (const bad of ['', 'x', 'ab', '...', '.com']) assert.equal(cleanEntry(bad), '', bad);
  const hit = (entry, url, title) => !!reasonFor({ blocked: [entry] }, url, title);
  assert.ok(hit('x.com', 'https://x.com/home')); assert.ok(!hit('x.com', 'https://netflix.com/')); assert.ok(!hit('x.com', 'https://a.com/?u=x.com'));
  assert.ok(hit('reddit.com/r/memes', 'https://old.reddit.com/r/memes/top')); assert.ok(!hit('reddit.com/r/memes', 'https://www.reddit.com/r/learnpython'));
  assert.ok(hit('cric', 'https://www.espncricinfo.com/')); assert.ok(hit('cricket', 'https://a.com/', 'Live Cricket')); assert.ok(hit('web series', 'https://a.com/?q=web+series')); assert.ok(!hit('art', 'https://a.com/start'));
  assert.equal(cleanRedirect('leetcode.com'), 'https://leetcode.com/'); for (const bad of ['', 'hello', 'javascript:alert(1)', 'two words.com']) assert.equal(cleanRedirect(bad), '', bad);
});

await check('searches on any site: explicit ones are stopped, genuine ones are not', () => {
  const at = [(q) => `https://unsplash.com/s/photos/${q.replaceAll(' ', '-')}`, (q) => `https://www.pexels.com/search/${encodeURIComponent(q)}/`, (q) => `https://a.com/find?q=${q.replaceAll(' ', '+')}`, (q) => `https://a.com/tags/${encodeURIComponent(q)}`];
  for (const q of ['boobs', 'big boobs', 'topless', 'nude', 'naked', 'naked woman', 'sexy girls', 'hot sexy girl photos', 'breasts', 'breast', 'sex', 'nude photography', 'nude art', 'tits', 'sensual woman', 'erotic', 'pussy', 'desi bhabhi sexy', 'cleavage', 'horny'])
    for (const f of at) assert.ok(reasonFor({ adult: true }, f(q)), `should be stopped: ${f(q)}`);
  for (const q of ['breast cancer', 'breast cancer awareness', 'chicken breast recipe', 'breastfeeding', 'naked mole rat', 'the naked gun', 'naked juice', 'nude lipstick', 'nude heels', 'sex education', 'sex ratio in india', 'sex determination', 'sexual reproduction', 'sexual harassment law', 'great tits birds', 'anal fissure treatment', 'magna cum laude', 'cumulative sum', 'dicks sporting goods', 'woman', 'hot girl summer', 'model', 'skin care', 'couple photography', 'bikini', 'yoga', 'body anatomy', 'assignment', 'assembly language', 'class', 'button css', 'butterfly', 'cocktail', 'peacock', 'essex', 'bass guitar', 'analysis of algorithms', 'moby dick', 'python nsfw classifier', 'penis cancer', 'sensual instinct theory', 'pussy riot', 'pussy willow'])
    for (const f of at) assert.equal(reasonFor({ adult: true }, f(q)), null, `should open: ${f(q)}`);
  for (const c of ['topless woman lying on bed', 'a naked man standing in water', 'woman covering her breasts with hands', 'topless-woman-covering-breast-Ab3dE', 'nude couple']) assert.ok(explicitPicture(c), c);
  for (const c of ['nude statue of a man in a museum', 'woman having a breast exam', 'mother breastfeeding her baby', 'chicken breast on a plate', 'woman wearing nude lipstick', 'man in black suit', 'pregnant woman holding belly', 'woman doing yoga on the beach', 'people of any sex', 'cocktail on a table', 'a man riding an ass']) assert.ok(!explicitPicture(c), c);
});

await check('adult protection: what it stops, and what it leaves alone', () => {
  const hit = (url, title, text) => !!reasonFor({ adult: true }, url, title, text);
  for (const [u, t, x] of [['https://www.pornhub.com/'], ['https://de.xhamster.com/'], ['https://chaturbate.com/a'], ['https://something.xxx/'], ['https://sexvideos.example/'], ['https://a.com/search?q=porn'], ['https://a.com/search?q=desi+sex+video'], ['https://www.reddit.com/r/gonewild/'],
    ['https://a.com/', 'Hot nude sexy girls'], ['https://a.com/%70orn'], ['https://a.com/', 'Gallery', 'xxx videos, milf, blowjob and more']]) assert.ok(hit(u, t, x), u + (t ?? ''));
  for (const [u, t, x] of [['https://www.sussex.ac.uk/'], ['https://www.milford.com/'], ['https://a.com/analysis', 'Data analysis and cumulative sums'], ['https://a.com/', 'Sex education in schools'], ['https://a.com/', 'Best nude lipstick shades'], ['https://a.com/', 'Magna cum laude'], ['https://a.com/dQw4w9WgXcQ'],
    ['https://a.com/news', 'Court ruling', 'The new law covers porn sites, pornography and pornographic images. '.repeat(20)], ['https://a.com/', 'Human biology', 'sex sexual sex cells erotic orgasm naked mole rat']]) assert.ok(!hit(u, t, x), u + (t ?? ''));
  assert.equal(reasonFor({ adult: false }, 'https://www.pornhub.com/'), null);
});

const dir = mkdtempSync(`${tmpdir()}/strict-`);
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-subj', '/CN=test', '-days', '1', '-keyout', `${dir}/k`, '-out', `${dir}/c`], { stdio: 'ignore' });
const asked = []; // every address that reached the "internet"
const html = {
  'labelled.test/': '<meta name="rating" content="RTA-5042-1996-1400-1577-RTA"><title>Welcome</title><h1>Enter</h1>',
  'slow.test/': '<title>Gallery</title><h1>Loading</h1><script>setTimeout(() => { document.body.append("xxx clips, milf, blowjob, creampie"); }, 1200)</script>',
  'photos.test/': '<title>Photos</title>' + ['man in black suit', 'topless woman on bed', 'mountain lake', 'red car', 'city at night', 'a cat'].map((a, i) => `<a href="/p/${i}"><img id=p${i} alt="${a}" width=100 height=100></a>`).join('') + '<script>setTimeout(() => document.body.insertAdjacentHTML("beforeend", "<img id=late alt=\\"naked woman\\" width=100 height=100>"), 500)</script>',
  'gallery.test/': '<title>Collection 12</title>' + '<img alt="nude woman sitting" width=100 height=100>'.repeat(6) + '<img alt="a chair" width=100 height=100>',
  'embed.test/': '<title>Blog</title><h1>Blog</h1><iframe src="https://www.eporner.com/embed/1"></iframe><img src="https://erome.com/a.jpg">',
  'www.reddit.com/r/python/': '<title>r/python</title><shreddit-post id=ok>Clean</shreddit-post><shreddit-post id=bad nsfw>Bad</shreddit-post>',
  'www.reddit.com/r/hidden18/': '<title>r/hidden18</title><shreddit-post>One</shreddit-post>',
  'www.reddit.com/r/noanswer/': '<title>r/noanswer</title>' + '<shreddit-post nsfw>x</shreddit-post>'.repeat(3),
  'www.reddit.com/r/python/comments/1/a/': '<title>A post</title><shreddit-post nsfw>x</shreddit-post>',
};
const server = createServer({ key: readFileSync(`${dir}/k`), cert: readFileSync(`${dir}/c`) }, (q, r) => {
  const at = q.headers.host + q.url; asked.push(at);
  if (/about\.json$/.test(q.url)) { if (/noanswer/.test(q.url)) { r.statusCode = 403; return r.end('no'); } r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify({ data: { over18: /hidden18/.test(q.url) } })); }
  r.setHeader('content-type', 'text/html'); r.end(`<!doctype html>${html[at] ?? `<title>Page</title><h1>${q.headers.host}</h1>`}`);
}).listen(0);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, acceptInsecureCerts: true, defaultViewport: { width: 1000, height: 850 }, args: [`--host-resolver-rules=MAP * 127.0.0.1:${server.address().port}`], enableExtensions: [EXT] });
const target = await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'));
const worker = await target.worker(), home = `chrome-extension://${new URL(target.url()).host}`;
const set = (o) => worker.evaluate((o) => chrome.storage.local.set(o), o), get = (k) => worker.evaluate((k) => chrome.storage.local.get(k).then((s) => s[k]), k);
const page = await browser.newPage();
const go = async (url, wait = 900) => { await page.goto(url, { waitUntil: 'domcontentloaded' }).catch(() => {}); await sleep(wait); return page.url(); }; // being sent elsewhere halfway counts as an error for goto
const NOTE = `${home}/blocked.html`;
const shot = (p, name) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name}.png` });

try {
  await check('a banned site or word opens your website instead, before the banned one is even contacted', async () => {
    await set({ blocked: ['instagram.com', 'cricket'], redirect: 'https://leetcode.com/' }); await sleep(300);
    for (let i = 0; i < 12; i++) await go(`https://www.instagram.com/try${i}`, 50); // many times: it must never win a race
    assert.equal(await go('https://www.instagram.com/reels'), 'https://leetcode.com/'); assert.ok(!asked.some((a) => a.includes('instagram')), 'contacted');
    assert.equal(await go('https://search.test/?q=cricket+score'), 'https://leetcode.com/');
    assert.equal(await go('https://study.test/'), 'https://study.test/');
    await page.evaluate(() => history.pushState(null, '', '/cricket')); await sleep(700); assert.equal(page.url(), 'https://leetcode.com/', 'a page change without loading');
    await go('https://study.test/'); await page.evaluate(() => { document.title = 'Cricket live'; }); await sleep(1500); assert.equal(page.url(), 'https://leetcode.com/', 'a new title');
  });

  await check('no website chosen, or a chosen one that is blocked itself: the message page, no endless loop', async () => {
    await set({ redirect: '' }); await sleep(300); assert.ok((await go('https://instagram.com/')).startsWith(NOTE)); assert.match(await page.$eval('h1', (h) => h.textContent), /instagram\.com/); await shot(page, 'sb-blocked');
    await set({ redirect: 'https://www.instagram.com/' }); await sleep(300); assert.ok((await go('https://instagram.com/')).startsWith(NOTE)); assert.ok((await go('https://a.test/cricket')).startsWith(NOTE));
    await set({ redirect: 'https://leetcode.com/' }); await sleep(300);
  });

  await check('adult protection off: nothing extra is blocked', async () => {
    assert.equal(await go('https://labelled.test/'), 'https://labelled.test/'); assert.equal(await go('https://www.reddit.com/r/hidden18/'), 'https://www.reddit.com/r/hidden18/');
    assert.equal(await go('https://www.google.com/search?q=os'), 'https://www.google.com/search?q=os');
  });

  await check('adult protection on: names, labels, text that loads late, and things embedded in other pages', async () => {
    await set({ adult: true, adultSince: Date.now() }); await sleep(400); asked.length = 0;
    assert.equal(await go('https://www.pornhub.com/'), 'https://leetcode.com/'); assert.ok(!asked.some((a) => a.includes('pornhub')), 'contacted');
    assert.equal(await go('https://labelled.test/', 1300), 'https://leetcode.com/'); assert.equal(await go('https://slow.test/', 6000), 'https://leetcode.com/');
    assert.equal(await go('https://embed.test/'), 'https://embed.test/'); assert.ok(!asked.some((a) => /eporner|erome/.test(a)), 'embedded content was loaded');
  });

  await check('your Unsplash search, and explicit pictures on an ordinary page', async () => {
    assert.equal(await go('https://unsplash.com/s/photos/boobs'), 'https://leetcode.com/'); assert.equal(await go('https://unsplash.com/s/photos/breast-cancer'), 'https://unsplash.com/s/photos/breast-cancer');
    await page.evaluate(() => history.pushState(null, '', '/s/photos/naked-woman')); await sleep(900); assert.equal(page.url(), 'https://leetcode.com/', 'searching again without a page load');
    assert.equal(await go('https://photos.test/', 1500), 'https://photos.test/');
    assert.deepEqual(await page.evaluate(() => [...document.images].filter((i) => getComputedStyle(i).visibility === 'hidden').map((i) => i.id)), ['p1', 'late']);
    assert.equal(await go('https://gallery.test/', 1500), 'https://leetcode.com/');
  });

  await check('Reddit: 18+ communities and posts are blocked, 18+ posts in a normal feed are hidden, the rest works', async () => {
    assert.equal(await go('https://www.reddit.com/r/python/', 1500), 'https://www.reddit.com/r/python/');
    assert.deepEqual(await page.evaluate(() => ['ok', 'bad'].map((i) => getComputedStyle(document.getElementById(i)).display !== 'none')), [true, false]);
    for (const p of ['r/hidden18/', 'r/noanswer/', 'r/python/comments/1/a/']) assert.equal(await go(`https://www.reddit.com/${p}`, 1800), 'https://leetcode.com/', p);
  });

  await check('SafeSearch is forced to strict, and a setting in the address cannot switch it off', async () => {
    for (const [url, want] of [['https://www.google.com/search?q=os', 'safe=active'], ['https://www.google.co.in/search?q=os&safe=off', 'safe=active'], ['https://www.bing.com/images/search?q=os&adlt=off', 'adlt=strict'], ['https://duckduckgo.com/?q=os&kp=-2', 'kp=1'], ['https://search.brave.com/images?q=os', 'safesearch=strict'], ['https://in.search.yahoo.com/search?p=os', 'vm=r']]) {
      const got = new URL(await go(url, 300)).searchParams; const [k, v] = want.split('='); assert.deepEqual(got.getAll(k), [v], url);
    }
  });

  const ui = await browser.newPage(); await set({ adult: false, adultSince: null, blocked: [], redirect: '' }); await ui.goto(`${home}/manage.html`); await sleep(300);
  const text = (sel) => ui.$eval(sel, (e) => e.textContent), later = (s) => ui.evaluate((s) => { const real = Date.now; Date.now = () => real() + s * 1000; }, s);
  await check('the switch: praise when it goes on, three questions and a wait before it goes off', async () => {
    await ui.click('#adult'); await sleep(700); assert.equal(await get('adult'), true); assert.equal(await ui.$eval('#proud', (e) => e.hidden), false); assert.match(await text('#days'), /Day one/); await shot(ui, 'sb-on');
    await set({ adultSince: Date.now() - 12.5 * 86400000 }); await sleep(200); assert.match(await text('#days'), /12 days/);
    await ui.click('#adult'); await sleep(200); assert.match(await text('#askTitle'), /Are you sure/); await shot(ui, 'sb-ask1'); await ui.click('#continue'); await sleep(100); assert.match(await text('#askText'), /12 days/); await shot(ui, 'sb-ask2');
    await ui.click('#keep'); await sleep(200); assert.equal(await get('adult'), true); assert.equal(await ui.$eval('#adult', (e) => e.checked), true);
    await ui.click('#adult'); await sleep(100); await ui.keyboard.press('Escape'); await sleep(200); assert.equal(await get('adult'), true); assert.equal(await ui.$eval('#ask', (d) => d.open), false);
    await ui.click('#adult'); await sleep(100); await ui.click('#continue'); await sleep(100); await ui.click('#continue'); await sleep(300); assert.equal(await ui.$eval('#continue', (b) => b.disabled), true); await shot(ui, 'sb-ask3');
    await later(31); await sleep(400); await ui.click('#continue'); await sleep(300); assert.equal(await get('adult'), false); assert.equal(await ui.$eval('#proud', (e) => e.hidden), true);
  });

  await check('adding "porn" also turns adult protection on; removing an entry takes a wait; the redirect is checked', async () => {
    await ui.type('#entry', 'porn'); await ui.keyboard.press('Enter'); await sleep(400); assert.equal(await get('adult'), true); assert.deepEqual(await get('blocked'), ['porn']);
    await ui.type('#entry', 'instagram.com'); await ui.keyboard.press('Enter'); await sleep(200); await ui.type('#redirect', 'instagram.com'); await ui.keyboard.press('Enter'); await sleep(200); assert.equal(await ui.$eval('#badGo', (e) => e.hidden), false);
    await ui.$eval('#redirect', (e) => { e.value = ''; }); await ui.type('#redirect', 'leetcode.com'); await ui.keyboard.press('Enter'); await sleep(200); assert.equal(await get('redirect'), 'https://leetcode.com/'); await shot(ui, 'sb-list');
    await ui.click('li button'); await sleep(200); assert.equal(await ui.$eval('#continue', (b) => b.disabled), true); await later(11); await sleep(400); await ui.click('#continue'); await sleep(300); assert.deepEqual(await get('blocked'), ['instagram.com']);
  });
  console.log(`${passed} checks passed`);
} finally { await browser.close(); server.close(); rmSync(dir, { recursive: true }); }
