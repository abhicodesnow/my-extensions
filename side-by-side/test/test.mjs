// Runs the extension in a real browser that has chrome.tabs.createSplit. Usage: npm i && CHROME=/snap/bin/brave npm test
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import puppeteer from 'puppeteer-core';

const site = createServer((q, r) => {
  r.setHeader('content-type', 'text/html');
  r.setHeader('x-frame-options', 'DENY'); // like Google, GitHub and banks: these can't be put in a frame
  r.setHeader('content-security-policy', "frame-ancestors 'none'");
  if (!q.headers.cookie) r.setHeader('set-cookie', 'login=yes; SameSite=Strict; HttpOnly');
  r.end(`<!doctype html><title>Page ${q.url.slice(1)}</title><input id=i><p id=cookie>${q.headers.cookie ?? 'signed out'}</p><script>window.loadedAt=performance.timeOrigin;n=0;setInterval(()=>n++,50)</script>`);
}).listen(0);
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, defaultViewport: null, args: ['--window-size=1400,900'],
  enableExtensions: [`${import.meta.dirname}/../extension`],
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const worker = await (await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('background.js'))).worker();
const ext = [...(await browser.extensions()).values()].find((e) => e.name === 'Side by Side');
const pages = {};
for (const n of ['A', 'B', 'C', 'D', 'E']) { pages[n] = await browser.newPage(); await pages[n].goto(`http://localhost:${site.address().port}/${n}`); }
const tabs = async () => Object.fromEntries((await worker.evaluate(() => chrome.tabs.query({}))).filter((t) => t.title.startsWith('Page ')).map((t) => [t.title.slice(5), t]));
const api = (fn, ...a) => worker.evaluate(fn, ...a);
const openPopup = async (n) => {
  await pages[n].bringToFront(); await sleep(200);
  const wait = browser.waitForTarget((t) => t.url().endsWith('/popup.html'));
  await pages[n].triggerExtensionAction(ext);
  const popup = await (await wait).asPage(); await sleep(350);
  return popup;
};
const put = async (current, other, side) => {
  const popup = await openPopup(current);
  if (side) await popup.click(`[value=${side}]`); await popup.type('#search', `page /${other}`);
  if (process.env.SHOTS) await popup.screenshot({ path: `${process.env.SHOTS}/popup.png` });
  await popup.keyboard.press('Enter'); await sleep(600);
  assert.ok(popup.isClosed(), popup.isClosed() || await popup.$eval('#status', (e) => e.textContent));
};
const beside = async (left, right, active) => {
  const t = await tabs();
  assert.ok(t[left].splitViewId > -1 && t[left].splitViewId === t[right].splitViewId, 'joined');
  assert.equal(t[right].index, t[left].index + 1, `${left} is left of ${right}`);
  assert.ok(t[active].active, `${active} stays the active one`);
  const [w1, w2] = await Promise.all([left, right].map((n) => pages[n].evaluate(() => [innerWidth, document.visibilityState, screenX])));
  assert.deepEqual([w1[1], w2[1]], ['visible', 'visible']);
  assert.ok(w1[0] < 900 && w2[0] < 900 && w1[0] + w2[0] > 1200, `widths ${w1[0]} + ${w2[0]}`);
};
const separate = async (n) => { const popup = await openPopup(n); await popup.click('#separate'); await sleep(700); };
// What the copies half shows, top to bottom: page name, sign-in cookie, height.
const grid = async () => {
  const target = browser.targets().find((t) => t.url().includes('/grid.html'));
  if (!target) return;
  const page = await target.asPage(); const panes = [];
  for (const el of await page.$$('iframe')) {
    const frame = await el.contentFrame();
    panes.push({ el, frame, title: await frame.title().catch(() => ''), height: (await el.boundingBox())?.height });
  }
  return { page, panes, names: panes.map((p) => p.title.slice(5)).join('') };
};
const splitOf = async () => (await api(() => chrome.tabs.query({}))).filter((t) => t.splitViewId > -1).sort((a, b) => a.index - b.index).map((t) => (t.url.includes('grid.html') ? 'grid' : t.title.slice(5)));
const build = async (n) => { // D is the tab being worked in
  await put('D', 'A', 'left'); await put('D', 'B'); if (n > 3) await put('D', 'C'); await sleep(900);
};
const reset = async () => { if ((await tabs()).D.splitViewId > -1) await separate('D'); };
let passed = 0;
const check = async (name, fn) => { await fn(); passed++; console.log('ok -', name); };

if (!process.env.PART || process.env.PART === 'two') {
await check('picks a far-away tab, puts it on the left, and nothing reloads', async () => {
  await pages.A.type('#i', 'half-written'); const was = await pages.A.evaluate(() => [loadedAt, n]);
  await put('D', 'A', 'left'); await beside('A', 'D', 'D');
  const now = await pages.A.evaluate(() => [loadedAt, n, document.querySelector('#i').value]);
  assert.equal(now[0], was[0]); assert.ok(now[1] > was[1]); assert.equal(now[2], 'half-written');
});
await check('swap sides, then separate', async () => {
  let popup = await openPopup('D'); if (process.env.SHOTS) await popup.screenshot({ path: `${process.env.SHOTS}/split.png` });
  await popup.click('#swap'); await sleep(600); await beside('D', 'A', 'D');
  popup = await openPopup('D'); await popup.click('#swap'); await sleep(600); await beside('A', 'D', 'D');
  popup = await openPopup('D'); await popup.click('#separate'); await sleep(500);
  const t = await tabs(); assert.deepEqual([t.A.splitViewId, t.D.splitViewId], [-1, -1]);
});
await check('on the right, from before and from after this tab', async () => {
  await put('C', 'E', 'right'); await beside('C', 'E', 'C');
  await separate('C'); await put('C', 'B', 'right'); await beside('C', 'B', 'C');
});
await check('takes a tab out of another split', async () => {
  await put('E', 'B', 'left'); await beside('B', 'E', 'E');
  assert.equal((await tabs()).C.splitViewId, -1);
});
await check('a tab from another window, without reloading it', async () => {
  const was = await pages.A.evaluate(() => loadedAt);
  await api(async (id) => { await chrome.windows.create({ tabId: id }); }, (await tabs()).A.id); await sleep(700);
  assert.notEqual((await tabs()).A.windowId, (await tabs()).C.windowId);
  await put('C', 'A', 'left'); await beside('A', 'C', 'C');
  assert.equal(await pages.A.evaluate(() => loadedAt), was);
});
await check('tabs in different groups, and pinned tabs', async () => {
  const t = await tabs();
  await api(async (b, d) => { await chrome.tabs.group({ tabIds: b }); await chrome.tabs.group({ tabIds: d }); }, t.B.id, t.D.id);
  await put('D', 'B', 'left'); await beside('B', 'D', 'D');
  assert.equal((await tabs()).B.groupId, (await tabs()).D.groupId);
  await separate('D'); await put('E', 'B', 'right'); await beside('E', 'B', 'E'); // E has no group
  await api((id) => chrome.tabs.update(id, { pinned: true }), t.C.id); await sleep(300);
  await put('D', 'C', 'left'); await beside('C', 'D', 'D');
  await api((id) => chrome.tabs.update(id, { pinned: true }), t.A.id); await sleep(300);
  await put('A', 'E', 'right'); await beside('A', 'E', 'A'); // this one is pinned
});
await check('remembers the side, and says so when nothing matches', async () => {
  const popup = await openPopup('B');
  assert.equal(await popup.$eval(':checked', (e) => e.value), 'right');
  await popup.type('#search', 'zzzz'); assert.equal(await popup.$eval('#status', (e) => e.textContent), 'No matching tabs.');
});
}
if (!process.env.PART || process.env.PART === 'copies') {
await check('a third and a fourth tab; the one in use never reloads, and the others stay signed in', async () => {
  await pages.D.type('#i', 'half-written'); const was = await pages.D.evaluate(() => loadedAt);
  await pages.A.evaluate(() => localStorage.setItem('saved', 'yes'));
  await build(3);
  let g = await grid(); assert.equal(g.names, 'AB'); assert.deepEqual(await splitOf(), ['grid', 'D']);
  const firstLoad = await g.panes[0].frame.evaluate(() => loadedAt);
  await put('D', 'C'); await sleep(900);
  g = await grid(); assert.equal(g.names, 'ABC');
  for (const p of g.panes) { assert.equal(await p.frame.$eval('#cookie', (e) => e.textContent), 'login=yes'); assert.ok(p.height > 150, `height ${p.height}`); }
  assert.equal(await g.panes[0].frame.evaluate(() => localStorage.getItem('saved')), 'yes');
  assert.equal(await g.panes[0].frame.evaluate(() => loadedAt), firstLoad, 'adding a fourth leaves the copies alone');
  assert.deepEqual(await pages.D.evaluate(() => [loadedAt, document.querySelector('#i').value]), [was, 'half-written']);
  if (process.env.SHOTS) await g.page.screenshot({ path: `${process.env.SHOTS}/grid.png` });
});
await check('four is the most', async () => {
  const popup = await openPopup('D'); if (process.env.SHOTS) await popup.screenshot({ path: `${process.env.SHOTS}/four.png` });
  assert.equal(await popup.$eval('#count', (e) => e.textContent), "4 tabs are side by side. That's the most.");
  assert.ok(await popup.$eval('#pick', (e) => e.hidden));
  const { error } = await popup.evaluate(async (d, e) => chrome.runtime.sendMessage({ add: e, current: d }), (await tabs()).D.id, (await tabs()).E.id);
  assert.equal(error, '4 tabs is the most.'); await popup.close();
});
await check('dividers move with the mouse and the keyboard', async () => {
  const g = await grid(); await g.page.bringToFront();
  const d = await (await g.page.$$('.divider'))[1].boundingBox();
  await g.page.mouse.move(d.x + 200, d.y + 4); await g.page.mouse.down(); await g.page.mouse.move(d.x + 200, d.y + 104, { steps: 10 }); await g.page.mouse.up();
  let now = (await grid()).panes.map((p) => p.height);
  assert.ok(Math.abs(now[0] - g.panes[0].height - 100) < 8, `${g.panes[0].height} -> ${now[0]}`); assert.ok(Math.abs(now[2] - g.panes[2].height) < 2);
  await (await g.page.$$('.divider'))[2].focus(); await g.page.keyboard.press('ArrowUp');
  assert.ok(Math.abs((await grid()).panes[2].height - now[2] - 30) < 2);
  await g.page.mouse.move(d.x + 200, d.y + 104); await g.page.mouse.down(); await g.page.mouse.move(d.x + 200, 0, { steps: 5 }); await g.page.mouse.up();
  now = (await grid()).panes.map((p) => p.height); assert.ok(now.every((h) => h > 30), `${now}`);
});
await check('swap sides without reloading any of them', async () => {
  const g = await grid(); const was = await Promise.all(g.panes.map((p) => p.frame.evaluate(() => loadedAt)));
  const popup = await openPopup('D'); await popup.click('#swap'); await sleep(700);
  assert.deepEqual(await splitOf(), ['D', 'grid']);
  assert.deepEqual(await Promise.all((await grid()).panes.map((p) => p.frame.evaluate(() => loadedAt))), was);
});
await check('a link to another site that refuses frames opens in its pane; a hidden frame inside a pane stays refused', async () => {
  const other = `http://other.localhost:${site.address().port}`;
  let g = await grid();
  await g.panes[1].frame.evaluate((u) => { location.href = u; }, `${other}/Z`); await sleep(1500);
  g = await grid(); assert.equal(g.names, 'AZC');
  await g.panes[1].frame.evaluate(() => { location.href = '/Y'; }); await sleep(1200);
  g = await grid(); assert.equal(g.names, 'AYC');
  await g.panes[0].frame.evaluate((u) => { const f = document.createElement('iframe'); f.src = u; document.body.append(f); }, `${other}/bank`); await sleep(700);
  const inner = g.panes[0].frame.childFrames()[0];
  assert.notEqual(await inner.title().catch(() => ''), 'Page bank');
});
await check('taking tabs out: 4 to 3 to 2, and the last two are real again', async () => {
  let g = await grid(); const was = await pages.C.evaluate(() => loadedAt);
  await (await g.page.$$('button'))[1].click(); await sleep(900);
  g = await grid(); assert.equal(g.names, 'AC'); assert.ok((await tabs()).Y, 'the page opened in the copy got its own tab');
  await (await g.page.$$('button'))[0].click(); await sleep(1200);
  assert.equal(await grid(), undefined); assert.deepEqual(await splitOf(), ['D', 'C']); await beside('D', 'C', 'D');
  assert.equal(await pages.C.evaluate(() => loadedAt), was);
});
}
if (!process.env.PART || process.env.PART === 'closing') {
await check('separate from 3: every tab is still there once, and no copies are left', async () => {
  await reset(); await build(3); await separate('D');
  assert.equal(await grid(), undefined); assert.deepEqual(await splitOf(), []);
  const all = (await api(() => chrome.tabs.query({}))).map((t) => t.title).filter((t) => /^Page [A-E]$/.test(t)).sort();
  assert.deepEqual(all, ['Page A', 'Page B', 'Page C', 'Page D', 'Page E']); assert.ok((await tabs()).D.active);
});
await check('adding a fourth while the third is still opening loses nothing', async () => {
  await put('D', 'A', 'left'); const t = await tabs();
  await api(async (d, b, c) => { await add(d, b); await add(d, c); }, t.D.id, t.B.id, t.C.id); await sleep(1200);
  assert.equal((await grid()).names, 'ABC'); await separate('D');
});
await check('the copies come back after a reload, as after a browser restart', async () => {
  await build(4); let g = await grid(); await g.page.reload(); await sleep(1200);
  g = await grid(); assert.equal(g.names, 'ABC'); await separate('D'); assert.equal(await grid(), undefined);
});
await check('adding from the copies side, and a page that cannot be copied', async () => {
  await build(3); const g = await grid(); await g.page.bringToFront(); await sleep(300);
  const wait = browser.waitForTarget((t) => t.url().endsWith('/popup.html')); await g.page.triggerExtensionAction(ext);
  const popup = await (await wait).asPage(); await sleep(350);
  await popup.type('#search', 'page /E'); await popup.keyboard.press('Enter'); await sleep(1200);
  assert.equal((await grid()).names, 'ABE'); await separate('D');
  await api(() => chrome.tabs.create({ url: 'brave://version', active: false })); await sleep(500);
  await put('D', 'A'); const p2 = await openPopup('D'); await p2.type('#search', 'version'); await p2.keyboard.press('Enter'); await sleep(500);
  assert.match(await p2.$eval('#status', (e) => e.textContent), /isn't an ordinary web page/); await beside('A', 'D', 'D'); await p2.close();
});
}
console.log(`${passed} checks passed`);
await browser.close(); site.close();
