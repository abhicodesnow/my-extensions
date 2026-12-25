// The dock with all our extensions, in a throwaway profile. CHROME=/snap/bin/brave runs it in Brave.
import { createServer } from 'node:http';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const docs = new URL('../../', import.meta.url).pathname, part = process.argv[2] ?? 'open';
const folders = readdirSync(docs).map((d) => `${docs}${d}/extension`).filter((d) => existsSync(`${d}/manifest.json`));
const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, f, ms = 6000) => { for (const end = Date.now() + ms; ;) { const x = await f(); if (x) return x; if (Date.now() > end) throw new Error(`waited for: ${what}`); await nap(60); } };
let passed = 0; const ok = (name) => { passed++; console.log('ok', name); };
const site = createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end('<title>Plain page</title><p>Hello'); }).listen(0);
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, enableExtensions: folders });
try {
  await nap(2500);
  const ID = 'dolmcnidikhndmpmffmcefnndmkhcgkj', DOCK = `chrome-extension://${ID}/`;
  const page = await b.newPage(); await page.goto(`http://localhost:${site.address().port}/`);
  const worker = await (await b.waitForTarget((t) => t.type() === 'service_worker' && t.url().startsWith(DOCK))).worker();
  const all = await worker.evaluate(() => chrome.management.getAll()), find = (n) => all.find((e) => e.name === n) ?? assert.fail(`${n} isn't installed`);
  const popups = (id) => b.targets().filter((t) => t.url().startsWith(`chrome-extension://${id}/`) && t.type() !== 'service_worker' && t.type() !== 'background_page');
  const dock = async () => { // the real popup, over the plain page
    for (let i = 0; ; i++) try {
      await page.bringToFront();
      await worker.evaluate(() => chrome.windows.getLastFocused().then((w) => chrome.windows.update(w.id, { focused: true })).then((w) => chrome.action.openPopup({ windowId: w.id })).catch(() => {}));
      await nap(400); // a popup that is about to be replaced is gone by then
      const p = await popups(ID)[0].asPage(); await p.waitForSelector('.tile', { timeout: 2000 }); return p;
    } catch (e) { if (i > 5) throw e; }
  };
  const press = (p, name) => p.evaluate((id) => document.querySelector(`[data-id="${id}"]`).click(), find(name).id).catch(() => {}); // it may close itself
  const said = (p) => p.$eval('#say', (e) => e.textContent);

  if (part === 'open') {
    for (const name of ['Ambient Tabs', 'cherry-blossom', 'Downloads to Drive', 'Side by Side', 'Smart Clipboard', 'Spotmark', 'stardust-trail', 'Lock-In Mode']) {
      const { id } = find(name), before = new Set(popups(id)), p = await dock();
      const start = Date.now(), seen = []; const log = (t) => seen.push(t); b.on('targetcreated', log);
      await press(p, name);
      const t = await until(`${name} popup`, () => popups(id).find((x) => !before.has(x) && /popup/.test(x.url())));
      assert.equal(popups(ID).length, 0, 'the dock closed');
      const took = Date.now() - start; await nap(700); b.off('targetcreated', log);
      assert.equal(popups(id).filter((x) => !before.has(x)).length, 1, `${name} is still open`); assert.equal(seen.filter((x) => x.url().includes('popup.html')).length, 1, `opened once: ${seen.map((x) => x.url())}`); // its address comes after it's created
      await (await t.asPage()).close().catch(() => {}); ok(`${name} opens (${took} ms)`);
    }
    for (const [name, url] of [['Strict Blocker', 'manage.html'], ['Clean PDF Reader', '']]) {
      const { id } = find(name);
      for (const t of popups(id)) await (await t.page())?.close();
      await press(await dock(), name);
      const t = await until(`${name} page`, () => popups(id).find((x) => x.type() === 'page' && x.url().includes(url)));
      await (await t.page()).close(); ok(`${name} opens its page`);
    }
    let p = await dock();
    for (const name of ['Video Gestures', 'Duplicate Tab Blocker', all.find((e) => /WhatsApp/.test(e.name)).name]) {
      await press(p, name); await until(`${name} paused`, async () => (await said(p)).endsWith('is paused.'));
      assert.match(await p.$eval(`[data-id="${find(name).id}"]`, (e) => e.textContent), /\(paused\)/);
      await press(p, name); await until(`${name} back`, async () => (await said(p)).endsWith('is working again.')); ok(`${name} switches`);
    }
    await press(p, 'Infinite Pages'); await until('site switch', async () => /for this site|can't run/.test(await said(p))); console.log('   ', await said(p)); ok('Infinite Pages answers');
    for (const [name, key] of [['Any Fullscreen', 'Alt+Shift+F'], ['Phone Handoff', 'Alt+Q'], ['Pop Out', 'Alt+P'], ['Snip Text', 'Alt+S']]) { await press(p, name); await until(`${name} shortcut`, async () => (await said(p)).includes(name)); const p2 = await said(p); assert.ok(key.split('+').every((k) => p2.split(/[ +]/).includes(k)), p2); }
    ok('page tools show their shortcut');
    await press(p, 'Video Pins'); await until('auto', async () => /by itself/.test(await said(p))); ok('nothing to open is explained');
    await press(p, 'Download Bubble'); const n = await until('notice', async () => { const t = popups(ID)[0]; const s = t && await said(await t.asPage()).catch(() => ''); return /Download Bubble didn't open/.test(s) && s; }); console.log('   ', n); ok('a failure brings the dock back with the reason');
  } else {
    let p = await b.newPage(); await p.setViewport({ width: 420, height: 580 }); await p.goto(`${DOCK}popup.html`); await p.waitForSelector('.tile'); await nap(500);
    if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}.png` });
    const layout = () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('section')].map((s) => [s.querySelector('h2').textContent, [...s.querySelectorAll('.tile span')].map((x) => x.textContent)])));
    const on = () => worker.evaluate(() => chrome.management.getAll().then((a) => a.filter((e) => e.enabled).map((e) => e.name).sort()));
    const pick = async (label) => { await until(label, () => p.$eval('#menu', (m) => m.matches(':popover-open'))); await p.evaluate((l) => [...document.querySelectorAll('#menu button')].find((x) => x.textContent === l).click(), label); };
    const more = (g) => p.click(`[aria-label="More for ${g}"]`);
    let l = await layout(); console.log(l);
    assert.equal(Object.values(l).flat().length, all.filter((e) => e.type === 'extension').length - 1); ok('every extension is in exactly one group');
    const tileMenu = (name) => p.evaluate((id) => document.querySelector(`[data-id="${id}"]`).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })), find(name).id);
    const start = await on();
    await tileMenu('Video Pins'); await pick('Turn off'); await until('off', async () => !(await on()).includes('Video Pins')); assert.deepEqual(await on(), start.filter((n) => n !== 'Video Pins'));
    await nap(300); await tileMenu('Video Pins'); await pick('Turn on'); await until('on', async () => (await on()).length === start.length); ok('one extension turns off and on, the rest stay as they are');
    for (const name of ['Strict Blocker', 'Lock-In Mode']) { await nap(200); await tileMenu(name); assert.ok(await p.$eval('#menu button', (x) => x.disabled && /stays on/.test(x.textContent))); await p.keyboard.press('Escape'); } ok('blockers are protected');
    await p.click('#add'); await p.waitForSelector('.head input[type=text]'); await nap(100); await p.keyboard.type('Mine'); await p.keyboard.press('Enter'); await until('named', async () => 'Mine' in await layout());
    await p.click(`[data-id="${find('Spotmark').id}"]`, { button: 'right' }); await pick('Mine'); await until('moved', async () => (await layout()).Mine.includes('Spotmark'));
    await p.evaluate((id) => { // a drag, as the browser sends it
      const t = document.querySelector(`[data-id="${id}"]`), to = document.querySelector('section'), d = { bubbles: true, cancelable: true, dataTransfer: new DataTransfer() };
      t.dispatchEvent(new DragEvent('dragstart', d)); to.dispatchEvent(new DragEvent('dragover', d)); to.dispatchEvent(new DragEvent('drop', d));
    }, find('Snip Text').id);
    await until('dropped', async () => (await layout()).Mine.length === 2); await p.reload(); await p.waitForSelector('.tile');
    assert.deepEqual((await layout()).Mine, ['Spotmark', 'Snip Text']); ok('new group, move and drag are remembered');
    await more('Mine'); await pick('Move down'); await until('down', async () => Object.keys(await layout())[1] === 'Mine');
    await more('Mine'); await pick(`Delete, and move all to ${Object.keys(await layout())[0]}`); l = await layout();
    assert.ok(!l.Mine && Object.values(l).flat().includes('Spotmark')); ok('deleting a group keeps its extensions');
    await p.type('#find', 'clip'); assert.deepEqual(Object.values(await layout()).flat(), ['Smart Clipboard']); ok('search');
    const other = await (await b.waitForTarget((t) => t.type() === 'service_worker' && t.url().includes(find('Strict Blocker').id))).worker();
    assert.notEqual(await other.evaluate((id) => Promise.race([chrome.runtime.sendMessage(id, { dock: 'how' }).then((r) => r?.how, () => null), new Promise((r) => setTimeout(r, 1500, 'none'))]), find('Video Gestures').id), 'toggle'); ok('other extensions are ignored');
  }
  console.log(`${part}: ${passed} checks passed`);
} finally { await b.close(); site.close(); }
