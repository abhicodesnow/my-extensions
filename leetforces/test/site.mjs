// A stand-in codeforces.com: real saved problem pages, a pretend login, submit form and verdicts. Nothing is sent to Codeforces.
import { createServer } from 'node:https';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
const here = import.meta.dirname, dir = mkdtempSync(`${process.env.TMPDIR || tmpdir()}/lf-`), assets = `${here}/assets`; mkdirSync(assets, { recursive: true });
execFileSync('openssl', ['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes', '-subj', '/CN=test', '-days', '1', '-keyout', `${dir}/key.pem`, '-out', `${dir}/cert.pem`], { stdio: 'ignore' });
export const site = { user: 'tester', human: false, same: false, sent: [], results: [], missing: [], api: [], codes: {}, hang: 0 }; // what the pretend site does, and what it got
const page = (n) => readFileSync(`${here}/pages/${n}.html`, 'utf8').replace(/<script async src="https:\/\/www.googletagmanager[^>]*><\/script>/, '');
const guard = '<script type="text/javascript">if (window.parent.frames.length > 0) { window.stop(); }</script>'; // copied from the real pages: they won't load inside another page
const form = (field, error = '') => `${guard}<div class="lang-chooser"></div><form class="submit-form" method="post"><input type="hidden" name="csrf_token" value="tok">${field}
  <select name="programTypeId"><option value="54">GNU G++17 7.3.0</option><option value="89">GNU G++20 13.2 (64 bit, winlibs)</option><option value="91">GNU G++23 14.2 (64 bit, msys2)</option><option value="31">Python 3.13.2</option><option value="70">PyPy 3.10 (7.3.15, 64bit)</option></select>
  <input type="checkbox" id="toggleEditorCheckbox"><textarea id="sourceCodeTextarea" name="source"></textarea><span class="error for__source">${error}</span>
  ${site.human ? '<input name="cf-turnstile-response" type="hidden" id="cf"><button type="button" id="tick" onclick="cf.value=1">I am human</button>' : ''}<input class="submit" type="submit" value="Submit"></form><img src="/never">`; // something on the page that never finishes loading
const server = createServer({ key: readFileSync(`${dir}/key.pem`), cert: readFileSync(`${dir}/cert.pem`) }, async (q, r) => {
  const url = new URL(q.url, 'https://codeforces.com'), path = url.pathname, html = (s) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.setHeader('x-frame-options', 'sameorigin'); r.end(s); };
  let m;
  if ((m = path.match(/^\/problemset\/problem\/(\d+)\/(\w+)/) ?? path.match(/^\/contest\/(\d+)\/problem\/(\w+)/))) { const f = `${path.slice(1).split('/')[0]}_${m[1]}_${m[2]}`; return existsSync(`${here}/pages/${f}.html`) ? html(page(f).replace('contest-state-phase">Finished', `contest-state-phase">${site.phase ?? 'Finished'}`).replace(/<a href="\/enter[^]*?Register<\/a>/, site.user ? `<a href="/profile/${site.user}">${site.user}</a>` : '$&')) : html('<title>Just a moment...</title>'); }
  if (/^\/contest\/2050\/?$/.test(path)) return html(page('contest_2050').replace(/<tr\s*>(?=\s*<td class="id">\s*<a href="\/contest\/2050\/problem\/A")/, '<tr class="accepted-problem">'));
  if ((m = path.match(/submit\/?(\d*)\/(\w+)$/))) {
    const field = path.startsWith('/problemset') ? '<input name="submittedProblemCode">' : '<select name="submittedProblemIndex"><option value="A">A</option><option value="G">G</option></select>';
    if (site.noForm) return html('<p>Something else</p>');
    if (q.method !== 'POST') return html(form(field));
    let body = ''; for await (const c of q) body += c; const got = Object.fromEntries(new URLSearchParams(body));
    if (site.same) return html(form(field, 'You have submitted exactly the same code before'));
    site.sent.push(got); const index = m[2]; let asked = 0;
    site.results.unshift({ id: 1000 + site.sent.length, get verdict() { return asked++ < 1 ? 'TESTING' : site.verdict ?? 'OK'; }, passedTestCount: 4, timeConsumedMillis: 46, memoryConsumedBytes: 3 << 20, creationTimeSeconds: 1796616241, programmingLanguage: 'C++20 (GCC 13-64)', problem: { index } });
    r.statusCode = 302; r.setHeader('location', `/contest/${path.match(/\d+/)[0]}/my`); return r.end();
  }
  if (path === '/never' || (/\/my$/.test(path) && site.hang-- > 0)) return; // hang: that many requests get no answer
  if (path === '/api/user.status') { r.setHeader('content-type', 'application/json'); return r.end(JSON.stringify({ status: 'OK', result: site.api })); }
  if ((m = path.match(/submission\/(\d+)$/))) return html(`<pre id="program-source-text">${(site.codes[m[1]] ?? '').replace(/</g, '&lt;')}</pre>`);
  if (/\/my$/.test(path)) return html(`<img src="/never"><table class="status-frame-datatable"><tr><th>#</th></tr>${site.results.filter((s) => !(s.id > site.lag)).map((s) => { const v = s.verdict, wait = v === 'TESTING'; return `<tr data-submission-id="${s.id}"><td class="id-cell"><a class="view-source" href="/contest/2050/submission/${s.id}">${s.id}</a></td>
    <td class="status-small"><span class="format-time" data-locale="en">Dec/24/2026 22:02</span></td><td class="status-party-cell"><a href="/profile/tester">tester</a></td><td class="status-small" data-problemId="1"><a href="/contest/2050/problem/${s.problem.index}"> ${s.problem.index} - Name </a></td><td> C++20 (GCC 13-64) </td>
    <td class="status-cell status-small status-verdict-cell" submissionId="${s.id}" waiting="${wait}"><span class="submissionVerdictWrapper" submissionId="${s.id}" submissionVerdict="${wait ? '' : v}">${wait ? 'Running on test <span class="verdict-format-judged">5</span>' : v === 'OK' ? "<span class='verdict-accepted'>Happy New Year!</span>" : "<span class='verdict-rejected'>Wrong answer on test <span class=\"verdict-format-judged\">5</span></span>"}</span></td>
    <td class="time-consumed-cell"> 46&nbsp;ms </td><td class="memory-consumed-cell"> 3100&nbsp;KB </td></tr>`; }).join('')}</table>`);
  if (/codeforces\.org/.test(path) || /mathjax/.test(path)) { // styles, scripts and fonts: fetched once, then kept
    const file = `${assets}/${path.replace(/\W+/g, '_')}`; if (!existsSync(file)) { const x = await fetch(`${'https://codeforces.com'}${path}`).catch(() => null); if (!x?.ok) { site.missing.push(path); r.statusCode = 404; return r.end(); } writeFileSync(file, Buffer.from(await x.arrayBuffer())); }
    r.setHeader('access-control-allow-origin', '*'); r.setHeader('content-type', { js: 'text/javascript', css: 'text/css', png: 'image/png' }[path.split('.').pop()] ?? 'application/octet-stream'); return r.end(readFileSync(file));
  }
  r.statusCode = 404; r.end();
}).listen(0);
// Accepted code goes to a throwaway repo here, never to the real one.
const run = Date.now() % 1e9, box = `${process.env.XDG_RUNTIME_DIR}/leetforces-test-${run}`, git = (d, ...a) => execFileSync('git', ['-C', d, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); mkdirSync(box);
git(box, 'init', '-q', '--bare', '-b', 'main', 'hub'); git(box, 'clone', '-q', 'hub', 'repo'); git(`${box}/repo`, 'checkout', '-q', '-B', 'main'); git(`${box}/repo`, 'config', 'user.name', 't'); git(`${box}/repo`, 'config', 'user.email', 't@example.com');
export const hub = (...a) => git(`${box}/hub`, ...a);
export const browser = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', pipe: true, defaultViewport: null, acceptInsecureCerts: true, enableExtensions: [`${here}/../extension`, ...(process.env.ALSO?.split(',') ?? [])],
  args: ['--window-size=1500,900', '--mute-audio', `--host-resolver-rules=MAP *codeforces.com 127.0.0.1:${server.address().port}`],
});
// Before any page opens, or the first one would talk to the real repo.
await (await (await browser.waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background.js'))).worker()).evaluate((test) => chrome.storage.local.set({ test }), run);
export const close = async () => { await browser.close(); rmSync(dir, { recursive: true }); rmSync(box, { recursive: true }); server.close(); server.closeAllConnections(); };
export const nap = (ms) => new Promise((r) => setTimeout(r, ms));
export async function open(path) {
  const p = await browser.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); await p.goto(`https://codeforces.com${path}`, { waitUntil: 'domcontentloaded' });
  await p.waitForSelector('#lf iframe', { timeout: 8000 }); let ide; for (let i = 0; i < 80 && !ide; i++) { ide = p.frames().find((f) => f.url().endsWith('ide.html')); await nap(100); }
  await ide.waitForSelector('.monaco-editor .view-line', { timeout: 10000 }); return { p, ide };
}
