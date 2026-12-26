// Drives the extension in a real browser on a stand-in Codeforces. Usage: npm i && npm test (CHROME=/snap/bin/brave TMPDIR=~/snap/brave/common for Brave). The runner must be installed.
import assert from 'node:assert/strict';
import { browser, close, hub, nap, open, site } from './site.mjs';
let failed = 0;
const tab = async () => (await browser.pages()).find((x) => /\/submit\//.test(x.url())); // the one it submits in
const check = async (name, f) => { try { await f(); console.log('ok -', name); } catch (e) { failed++; console.log('FAILED -', name, '\n  ', String(e.message).slice(0, 500)); } };
const until = async (f, want, ms = 15000) => { let got; for (const end = Date.now() + ms; Date.now() < end; await nap(100)) { got = await f().catch((e) => e.message); if (want instanceof RegExp ? want.test(got) : got === want) return got; } assert.fail(`wanted ${want}, got ${got}`); };
const write = (ide, code) => ide.evaluate((c) => editor.setValue(c), code), title = (ide) => () => ide.$eval('#result h1', (e) => e.firstChild.textContent), result = (ide) => () => ide.$eval('#result', (e) => e.innerText);
const run = async (ide, want) => { await ide.evaluate(() => document.querySelector('#result').replaceChildren()); await ide.click('#run'); return until(title(ide), want); };
const T = '#include <bits/stdc++.h>\nusing namespace std;\n', GOOD = `${T}int main(){int w;cin>>w;cout<<(w>2&&w%2==0?"yes":"no");}`;
try {
  let { p, ide } = await open('/problemset/problem/4/A');
  await check('the sample, limits and old-style line breaks are read from the page', async () => assert.deepEqual(await ide.evaluate(() => [info.id, info.ms, info.mb, info.samples]), ['4A', 1000, 64, [{ in: '8\n', want: 'YES\n' }]]));
  await check('Run: right, wrong, and a compile error marked on its line', async () => {
    await write(ide, GOOD.replace('yes', 'YES')); await run(ide, 'All cases passed'); await write(ide, GOOD.replace('w>2&&', '0&&')); await run(ide, 'Wrong Answer');
    await write(ide, `${T}int main(){\n  int x = y;\n}`); await run(ide, 'Compile Error'); assert.equal(await ide.evaluate(() => monaco.editor.getModelMarkers({ owner: 'run' })[0].startLineNumber), 4);
  });
  await check('a crash shows the reason and the line', async () => { await write(ide, `${T}int main(){\n  vector<int> v(2); int i; cin >> i;\n  v[i*1000000] = 1;\n}`); await run(ide, 'Runtime Error'); assert.match(await result(ide)(), /outside[^]*Go to line 5/); });
  await check('an own test case is run and is still there after a reload, and so is the code', async () => {
    await write(ide, GOOD.replace('yes', 'YES').replace('no', 'NO')); await ide.click('#t-cases'); await ide.click('[title="Add a test case"]'); await ide.evaluate(() => { const [a, b] = document.querySelectorAll('#cases textarea'); a.value = '3'; a.oninput({ target: a }); b.value = 'YES'; b.oninput({ target: b }); });
    await run(ide, 'Wrong Answer'); assert.match(await result(ide)(), /Case 2/); await nap(600); await p.close(); ({ p, ide } = await open('/problemset/problem/4/A'));
    assert.match(await ide.evaluate(() => editor.getValue()), /w>2&&/); assert.equal(await ide.$$eval('#cases .chip', (c) => c.filter((x) => /Case/.test(x.textContent)).length), 2);
  });
  await check('switching to Python and back keeps both', async () => {
    const pick = (l) => ide.evaluate((v) => { const s = document.querySelector('#lang'); s.focus(); s.value = v; s.dispatchEvent(new Event('change')); }, l);
    await pick('py'); await until(() => ide.evaluate(() => editor.getValue()), /import sys/); await write(ide, 'w=int(input())\nprint("YES" if w>2 and w%2==0 else "NO")'); await run(ide, 'Wrong Answer'); await pick('cpp20'); await until(() => ide.evaluate(() => editor.getValue()), /bits/); await pick('py'); await until(() => ide.evaluate(() => editor.getValue()), /w=int/); await pick('cpp20'); await until(() => ide.evaluate(() => editor.getValue()), /bits/);
  });
  await check('typing suggests C++ names and snippets', async () => { await write(ide, `${T}`); await ide.evaluate(() => { editor.setPosition({ lineNumber: 3, column: 1 }); editor.focus(); }); await p.keyboard.type('priority_q', { delay: 30 }); await ide.waitForSelector('.suggest-widget.visible', { timeout: 5000 }); await nap(300); await p.keyboard.press('Tab'); await until(() => ide.evaluate(() => editor.getLineContent ? '' : editor.getModel().getLineContent(3)), 'priority_queue'); });
  await check('Submit sends the code and compiler through the site’s own form, then shows the verdict', async () => {
    await write(ide, GOOD); await ide.click('#submit'); await until(title(ide), 'Accepted', 25000); const s = site.sent.at(-1);
    assert.deepEqual([site.sent.length, s.source.replaceAll('\r', ''), s.programTypeId, s.submittedProblemCode, s.csrf_token], [1, GOOD, '89', '4A', 'tok']); await until(() => p.$eval('.lf-subs td', (e) => e.textContent), 'Accepted'); await until(async () => (await browser.pages()).filter((x) => /submit|\/my/.test(x.url())).length, 0);
  });
  await check('Submissions: verdict, time, memory, language and date', async () => assert.deepEqual(await p.$$eval('.lf-subs tr:first-child td', (t) => t.map((x) => x.textContent)), ['Accepted', '46 ms', '3100 KB', 'C++20 (GCC 13-64)', 'Dec/24/2026 22:02']));
  await check('accepted code is saved to GitHub with its name, rating and topics', async () => {
    await until(result(ide), /Saved to GitHub/); assert.equal(hub('show', 'main:solutions/4A-watermelon.cpp'), GOOD); assert.match(hub('show', 'main:README.md'), /\| 800 \| \[4A\. Watermelon\]\(https:\/\/codeforces\.com\/problemset\/problem\/4\/A\) \| brute force, math \|/);
  });
  await check('an older verdict is never shown as the new one', async () => {
    site.lag = site.results[0].id; await write(ide, `${GOOD}//new`); await ide.click('#submit'); await nap(5000); const early = await title(ide)(); site.lag = undefined; assert.match(early, /^Sent/); await until(title(ide), 'Accepted', 15000); assert.equal(site.sent.length, 2); site.sent.pop(); site.results.shift();
  });
  await check('with "My submissions" open in another tab (and ALSO=<Duplicate Tab Blocker>), the verdict still comes', async () => {
    const other = await browser.newPage(); await other.goto('https://codeforces.com/contest/4/my', { waitUntil: 'domcontentloaded' }); await p.bringToFront(); await write(ide, `${GOOD}//dup`); await ide.click('#submit'); await until(title(ide), 'Accepted', 15000); assert.equal(site.sent.length, 2); site.sent.pop(); site.results.shift(); await other.close().catch(() => {}); await p.bringToFront();
  });
  await check('the same code twice: Codeforces’ own message', async () => { site.same = true; await ide.click('#submit'); await until(title(ide), 'You have submitted exactly the same code before'); site.same = false; assert.equal(site.sent.length, 1); });
  await p.close();

  ({ p, ide } = await open('/contest/2050/problem/G'));
  await check('contest: letters, solved ones, and Submit with a wrong answer', async () => {
    await until(() => p.$$eval('.lf-letters a', (a) => a.map((x) => x.textContent + (x.className.includes('lf-done') ? '*' : '')).join('')), 'A*BCDEFG'); assert.equal(await p.$eval('.lf-here', (a) => a.textContent), 'G');
    site.verdict = 'WRONG_ANSWER'; await write(ide, GOOD); await p.bringToFront(); await p.focus('.lf-tab'); await p.keyboard.down('Control'); await p.keyboard.press('Enter'); await p.keyboard.up('Control'); await until(title(ide), 'Wrong answer on test 5', 25000); assert.equal(site.sent.at(-1).submittedProblemIndex, 'G');
  });
  await check('all text of the problem is readable, on the dark and the light theme', async () => {
    assert.deepEqual(site.missing.filter((x) => x.endsWith('.css')), [], 'style sheets that could not be fetched');
    await p.evaluate(() => document.querySelector('.sample-tests').insertAdjacentHTML('beforeend', '<div class="interaction-log"><div class="title">Log</div><pre><span class="interaction-log-line IN"><span class="direction">&lt; </span>3</span>\n<span class="interaction-log-line OUT"><span class="direction">&gt; </span>5</span></pre></div><p><code>code</code> <span class="tex-font-style-tt">tt</span></p><pre class="verbatim">verbatim</pre><pre class="lstlisting"><code>listing</code></pre><table class="tex-tabular bordertable"><thead><tr><th>head</th></tr></thead><tbody><tr><td>cell</td></tr></tbody></table>'));
    await p.evaluate(() => { const [d, s] = document.querySelectorAll('.lf-tab'); s.click(); return new Promise((r) => setTimeout(() => { d.click(); r(); }, 800)); }); assert.ok(await p.$('.lf-subs td'));
    for (const dark of [true, false]) {
      await ide.evaluate((d) => { chrome.storage.local.set({ dark: d }); }, dark); await until(() => p.evaluate(() => document.documentElement.classList.contains('lf-dark')), dark); await nap(300);
      const bad = await p.evaluate(() => {
        const rgb = (c) => c.match(/[\d.]+/g).map(Number), light = (c) => { const [r, g, b] = c.map((v) => ((v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)); return .2126 * r + .7152 * g + .0722 * b; };
        const seen = [], texts = [], walk = document.createTreeWalker(document.querySelector('#lf'), NodeFilter.SHOW_TEXT); for (let n; n = walk.nextNode();) texts.push(n);
        document.querySelector('.lf-subs').hidden = false; // both tabs at once
        for (const n of texts) {
          const e = n.parentElement; if (!n.data.trim() || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) || e.closest('script, style, .MJX_Assistive_MathML, .MathJax_Preview')) continue;
          let b = e, back; while (b && !((back = rgb(getComputedStyle(b).backgroundColor))[3] === undefined || back[3] > .9)) b = b.parentElement;
          const [x, y] = [light(rgb(getComputedStyle(e).color).slice(0, 3)), light((b ? back : [255, 255, 255]).slice(0, 3))], contrast = (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
          if (contrast < 4.5) seen.push(`${e.className || e.tagName}: ${n.data.trim().slice(0, 20)} (${contrast.toFixed(1)})`);
        }
        document.querySelector('.lf-subs').hidden = true; return seen;
      });
      assert.deepEqual(bad, [], `dark: ${dark}`);
    }
  });
  await check('the "are you human" check is shown to you, and nothing is sent before you answer it', async () => {
    site.human = true; site.verdict = 'OK'; const n = site.sent.length; await write(ide, `${GOOD}//2`); await p.bringToFront(); await ide.click('#submit'); await until(title(ide), /^Codeforces wants/); assert.equal(site.sent.length, n);
    let t = await tab(); assert.equal(await t.evaluate(() => document.visibilityState), 'visible'); await t.click('#tick'); await until(title(ide), 'Accepted', 25000); assert.equal(site.sent.length, n + 1); assert.equal(await p.evaluate(() => document.visibilityState), 'visible');
    await write(ide, `${GOOD}//3`); await ide.click('#submit'); await until(title(ide), /^Codeforces wants/); t = await tab(); await t.close(); await until(title(ide), 'The tab was closed. Nothing was sent.'); assert.equal(site.sent.length, n + 1); site.human = false;
  });
  await p.close(); site.phase = 'Contest is running'; ({ p, ide } = await open('/contest/2050/problem/G'));
  await check('during a contest the code stays here, and goes to GitHub afterwards', async () => {
    const n = hub('rev-list', '--count', 'main'); await write(ide, `${GOOD}//contest`); await ide.click('#submit'); await until(result(ide), /Saved on this laptop\. It goes/, 25000); assert.equal(hub('rev-list', '--count', 'main'), n);
    await p.reload({ waitUntil: 'domcontentloaded' }); await nap(2500); assert.equal(hub('rev-list', '--count', 'main'), n); site.phase = 'Finished'; await p.close(); ({ p, ide } = await open('/contest/2050/problem/G')); await until(async () => hub('grep', '-c', '//contest', 'main', '--', 'solutions'), /:1$/);
  });
  await check('a submissions list that never answers doesn’t stop Submit', async () => { site.hang = 1; const n = site.sent.length; await write(ide, `${GOOD}//slow`); await ide.click('#submit'); await until(title(ide), 'Accepted', 25000); assert.equal(site.sent.length, n + 1); await until(result(ide), /Saved to GitHub/); });
  await check('accepted code sent another way is saved later: once, with its date, and not while its contest may be on', async () => {
    const now = Math.floor(Date.now() / 1000), sub = (id, index, age, more = {}) => ({ id, verdict: 'OK', creationTimeSeconds: now - age, programmingLanguage: 'C++20 (GCC 13-64)', author: { participantType: 'CONTESTANT' }, problem: { contestId: 2300, index, name: `Name ${index}`, rating: 1100, tags: ['dp'] }, ...more });
    site.api = [sub(9, 'E', 60), sub(8, 'D', 90000, { verdict: 'WRONG_ANSWER' }), sub(7, 'C', 90000), sub(6, 'C', 90001), sub(5, 'B', 40 * 86400), sub(4, 'A', 90000, { programmingLanguage: 'Java 21' }), sub(3, 'F', 60, { author: { participantType: 'PRACTICE' }, programmingLanguage: 'PyPy 3.10' })];
    site.codes = Object.fromEntries(site.api.map((s) => [s.id, `code<${s.id}>\r\nend`])); const n = +hub('rev-list', '--count', 'main');
    for (let i = 0; i < 2; i++) { await ide.evaluate(() => chrome.storage.local.set({ caught: 0 })); await p.close(); ({ p, ide } = await open('/contest/2050/problem/G')); await until(() => ide.evaluate(async () => (await chrome.storage.local.get('caught')).caught > 0), true); }
    assert.equal(+hub('rev-list', '--count', 'main'), n + 2); assert.equal(hub('show', 'main:solutions/2300C-name-c.cpp'), 'code<7>\nend'); assert.equal(hub('show', 'main:solutions/2300F-name-f.py'), 'code<3>\nend');
    const c = JSON.parse(hub('show', 'main:problems.json'))['2300C']; assert.deepEqual([c.name, c.rating, c.tags, c.url, c.solved], ['Name C', 1100, ['dp'], 'https://codeforces.com/contest/2300/problem/C', new Date((now - 90000) * 1000).toLocaleDateString('sv')]); site.api = [];
  });
  await check('the page itself can’t press Run through our background', async () => assert.equal(await p.evaluate(() => typeof chrome?.runtime?.sendMessage), 'undefined'));
  await p.close(); site.user = '';
  site.user = 'tester'; ({ p, ide } = await open('/problemset/problem/4/A'));
  await check('a submit page without its form is shown to you, and can be closed', async () => { const n = site.sent.length; site.noForm = true; await write(ide, GOOD); await ide.click('#submit'); await until(title(ide), /^Codeforces didn’t show/); await (await tab()).close(); await until(title(ide), /^The tab was closed/); site.noForm = false; assert.equal(site.sent.length, n); });
  await p.close(); site.user = '';
  ({ p, ide } = await open('/problemset/problem/2050/C'));
  await check('logged out: says so and sends nothing', async () => { const n = site.sent.length; await write(ide, GOOD); await ide.click('#submit'); await until(title(ide), /^Log in/); assert.equal(site.sent.length, n); });
  await check('"Normal page" brings the usual page back, and the layout returns when switched on', async () => {
    await Promise.all([p.waitForNavigation({ waitUntil: 'domcontentloaded' }), p.click('.lf-off')]); await nap(500); assert.equal(await p.$('#lf'), null); assert.ok(await p.$eval('#sidebar', (e) => e.offsetWidth > 0));
    const x = await browser.newPage(); await x.goto(`chrome-extension://${[...(await browser.extensions()).values()].find((e) => e.name === 'LeetForces').id}/ide.html`); await x.evaluate(() => chrome.storage.local.set({ off: false })); await x.close(); await p.waitForSelector('#lf iframe', { timeout: 8000 });
  });
  await check('a "Just a moment" page is left alone', async () => { await p.goto('https://codeforces.com/contest/9999/problem/A'); await nap(500); assert.deepEqual([await p.$('#lf'), await p.evaluate(() => document.documentElement.className)], [null, '']); });
} finally { await close(); }
console.log(failed ? `${failed} failed` : 'all passed'); process.exit(failed ? 1 : 0);
