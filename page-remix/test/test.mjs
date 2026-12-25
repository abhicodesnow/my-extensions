// Runs Page Remix in a real browser on a page made to be awkward. Usage: npm i && npm test (CHROME=/snap/bin/brave for Brave)
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import puppeteer from 'puppeteer-core';
const nap = (ms) => new Promise((r) => setTimeout(r, ms)); let failed = 0, load = 0;
const check = async (name, f) => { try { await f(); console.log('ok -', name); } catch (e) { failed++; console.log('FAILED -', name, '\n  ', String(e.stack).slice(0, 600)); } };
const junk = () => `css-${Math.random().toString(36).slice(2, 8)}`; // a new class name on every load, as many sites do
const html = () => `<!doctype html><title>t</title><style>body{margin:0;font:16px sans-serif}.row{display:flex;gap:10px}.sidebar{width:200px;height:300px;background:#cde}.main{flex:1;height:300px;background:#eee}.card{height:60px;background:#fdc;margin:5px}.ad{display:block!important;height:50px;background:#f99}#feed{height:200px;overflow:auto}.tall{height:2000px}.clip{overflow:hidden;width:300px;height:80px}.clip p{margin:0;width:100px;height:40px;background:#9f9}</style>
<header class="${junk()} top-nav" style="height:50px;background:#abc">Header</header><div class="row"><aside class="sidebar ${junk()}"><h2>Side things</h2></aside><div class="main ${junk()}"><div class="card">1</div><div class="card">2</div><div class="card promo">3</div><button id="b" onclick="document.title='clicked'">Press</button></div></div>
<div class="ad" style="display:block!important">Advert</div><div class="${junk()}"><div class="${junk()}" style="height:40px;background:#aaf">first</div><div class="${junk()}" style="height:40px;background:#aff">second</div></div><img alt="A picture" width="200" height="100" src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='200' height='100'%3E%3Crect width='200' height='100' fill='teal'/%3E%3C/svg%3E">
<div class="clip"><p>clipped</p></div><div class="card__${Math.random().toString(36).slice(2, 8)}9" style="height:40px"><p style="margin:0">Some <a href="#x">linked words</a> here</p></div><div id="feed"><div class="tall">feed</div></div><div class="tall">end</div><lock-in-timer style="position:fixed;right:0;top:0;width:90px;height:40px;background:red">25:00</lock-in-timer><script nonce="n">window.redraw=()=>{const s=document.querySelector('.sidebar');s.replaceWith(s.cloneNode(true))}</script>`;
const server = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.setHeader('content-security-policy', "default-src 'none'; script-src 'nonce-n' 'unsafe-hashes'; style-src 'unsafe-inline'; img-src data:"); r.end(html()); }).listen(0);
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, enableExtensions: [`${import.meta.dirname}/../extension`], defaultViewport: { width: 1200, height: 800 }, args: ['--mute-audio', '--host-resolver-rules=MAP *.test 127.0.0.1'] });
const url = (path = '/', host = 'www.site.test') => `http://${host}:${server.address().port}${path}`;
try {
  const p = await b.newPage(); await p.goto(url()); const ext = [...(await b.extensions()).values()].find((e) => e.name === 'Page Remix');
  const edit = async (on = true) => { await p.bringToFront(); await p.triggerExtensionAction(ext); for (let i = 0; i < 50 && !!(await p.$('page-remix')) !== on; i++) await nap(50); await nap(150); };
  const box = (s) => p.$eval(s, (e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }; }), seen = (s) => p.$$eval(s, (a) => a.filter((e) => e.checkVisibility()).length);
  const drag = async (x, y, dx, dy) => { await p.mouse.move(x, y); await p.mouse.down(); await p.mouse.move(x + dx / 2, y + dy / 2); await p.mouse.move(x + dx, y + dy); await p.mouse.up(); await nap(120); };
  const click = async (x, y) => { await p.mouse.move(x, y); await nap(60); await p.mouse.click(x, y); await nap(120); }, key = async (k) => { await p.keyboard.press(k); await nap(120); };
  const reload = async (path) => { await p.goto(url(path)); await nap(150); };
  const before = await box('.sidebar');

  await edit();
  await check('hide: an advert with its own !important, gone at once and after a reload, before the page is drawn', async () => {
    const a = await box('.ad'); await click(600, a.y + 20); await key('Delete'); assert.equal(await seen('.ad'), 0); await reload(); assert.equal(await seen('.ad'), 0);
  });
  await edit();
  await check('move: drag the sidebar by its middle; it stays after a reload, on other pages, and when the site draws it again', async () => {
    await click(100, 250); await drag(100, 250, 300, 40); let r = await box('.sidebar'); assert.deepEqual([r.x - before.x, r.y - before.y], [300, 40]);
    await reload(); r = await box('.sidebar'); assert.deepEqual([r.x - before.x, r.y - before.y], [300, 40]); await reload('/other'); assert.equal((await box('.sidebar')).x, 300); await p.evaluate(() => redraw()); assert.equal((await box('.sidebar')).x, 300);
  });
  await reload(); await edit();
  await check('resize: the right dot makes the sidebar wider, and its height stays', async () => { let r = await box('.sidebar'); await click(r.x + 100, r.y + 200); await drag(r.x + r.w, r.y + r.h / 2, 120, 30); r = await box('.sidebar'); assert.deepEqual([r.w, r.h, r.x], [320, 300, 300]); });
  await check('a picture keeps its shape when resized by the corner', async () => { await p.evaluate(() => document.querySelector('img').scrollIntoView({ block: 'center' })); await key('Escape'); const r = await box('img'); await click(r.x + 90, r.y + 50); await drag(r.x + r.w, r.y + r.h, 100, 10); const n = await box('img'); assert.deepEqual([n.w, n.h], [300, 150]); });
  await check('undo takes back the last step only', async () => { await p.keyboard.down('Control'); await p.keyboard.press('z'); await p.keyboard.up('Control'); await nap(150); assert.equal((await box('img')).w, 200); assert.equal((await box('.sidebar')).w, 320); await p.evaluate(() => scrollTo(0, 0)); });
  await check('the page’s own buttons don’t react while you edit, and do afterwards', async () => { await key('Escape'); const r = await box('#b'); await click(r.x + 10, r.y + 8); assert.equal(await p.title(), 't'); await key('Escape'); await key('Escape'); assert.equal(await p.$('page-remix'), null); });
  await check('no name, only a place: remembered by position and only for pages like this one', async () => {
    await reload('/item/12'); await edit(); await p.evaluate(() => [...document.querySelectorAll('div')].find((e) => e.textContent === 'second').scrollIntoView({ block: 'center' })); const spot = await p.evaluate(() => { const r = [...document.querySelectorAll('div')].find((e) => e.textContent === 'second').getBoundingClientRect(); return [r.x + 500, r.y + 20]; });
    await click(...spot); await key('Delete'); const there = () => p.evaluate(() => [...document.querySelectorAll('div')].find((e) => e.textContent === 'second').checkVisibility()); assert.equal(await there(), false); assert.equal(await p.evaluate(() => [...document.querySelectorAll('div')].find((e) => e.textContent === 'first').checkVisibility()), true);
    await reload('/item/98'); assert.equal(await there(), false); await reload('/about'); assert.equal(await there(), true);
  });
  await check('clicking a link means its whole text; a half-lasting name like card__x7Kp2 is found again', async () => {
    await reload('/half'); await edit(); await p.evaluate(() => document.querySelector('p a').scrollIntoView({ block: 'center' })); const r = await box('p a'); await click(r.x + 10, r.y + 8); await key('ArrowUp'); await key('Delete'); assert.equal(await seen('p a'), 0); await reload('/half'); assert.equal(await seen('p a'), 0); assert.equal(await seen('.clip p'), 1);
  });
  await check('Lock-In’s timer can’t be chosen', async () => { await reload(); await edit(); await click(1150, 20); await key('Delete'); assert.equal(await seen('lock-in-timer'), 1); });
  await check('scrolling still works while editing, also inside a box', async () => { await p.evaluate(() => scrollTo(0, 0)); await p.evaluate(() => document.querySelector('#feed').scrollIntoView({ block: 'center' })); const r = await box('#feed'); await p.mouse.move(r.x + 50, r.y + 50); await p.mouse.wheel({ deltaY: 120 }); await nap(200); assert.equal(await p.$eval('#feed', (e) => e.scrollTop), 120); await p.mouse.move(600, 20); const y = await p.evaluate(() => scrollY); await p.mouse.wheel({ deltaY: 100 }); await nap(200); assert.equal(await p.evaluate(() => scrollY), y + 100); await edit(false); });
  await check('another website isn’t changed', async () => { await p.goto(url('/', 'www.other.test')); await nap(150); assert.equal(await seen('.ad'), 1); assert.equal((await box('.sidebar')).x, before.x); });
  await check('names: tool-made and passing ones are refused, real ones kept', async () => {
    const x = await b.newPage(); await x.goto(`chrome-extension://${ext.id}/manifest.json`); const { readFileSync } = await import('node:fs'); await x.evaluate(readFileSync(`${import.meta.dirname}/../extension/select.js`, 'utf8'));
    const got = await x.evaluate(() => ['css-1x2y3z', 'sc-bdVaJa', 'x1n2onr6', '_3xK9a', 'card__a1B2c', 'MjjYud', 'yuRUbf', 'gLFyf', 'ciTEIc', 'active', 'is-open', 'md:flex', 'item-48213', 'sidebar', 'navBar', 'col-2', 'top-nav', 'btnPrimary', 'post_title', 'h1-title', 'Header'].filter(pageRemixSelect.lasting)); assert.deepEqual(got, ['sidebar', 'navBar', 'col-2', 'top-nav', 'btnPrimary', 'post_title', 'h1-title', 'Header']); await x.close();
  });
} finally { await b.close(); server.close(); }
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
