// The right half of the page: editor, test cases, results. It lives in a frame of its own, so Codeforces' styles and scripts can't touch it.
const $ = (id) => document.getElementById(id), get = (k) => chrome.storage.local.get(k).then((s) => s[k]), set = (k, v) => chrome.storage.local.set({ [k]: v });
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const CODEFORCES = 'https://codeforces.com', tell = (m) => parent.postMessage(m, CODEFORCES);
const TEMPLATE = {
  cpp: '#include <bits/stdc++.h>\nusing namespace std;\n\nvoid solve() {\n    \n}\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    int t = 1;\n    // cin >> t;\n    while (t--) solve();\n}\n',
  py: 'import sys\ninput = sys.stdin.readline\n\ndef solve():\n    pass\n\nsolve()\n',
};
const kind = () => ($('lang').value === 'py' ? 'py' : 'cpp');
let info, editor, cases = [], at = 0, timer;

self.MonacoEnvironment = { getWorkerUrl: () => 'editor/worker.js' };

addEventListener('message', (e) => {
  if (e.source !== parent || e.origin !== CODEFORCES) return;
  if (e.data.info && !info) start(e.data.info);
  if (e.data.press && info) $(e.data.press).click();
  if (e.data.verdict) verdict(e.data.verdict);
  if (e.data.saved && $('kept')) $('kept').replaceChildren(e.data.saved.text, ...(e.data.saved.url?.startsWith('https://github.com/') ? [' · ', el('a', { href: e.data.saved.url, target: '_blank', textContent: 'Open' })] : []));
});
tell({ ready: true });

async function start(problem) {
  info = problem; const s = await chrome.storage.local.get(['lang', 'font', 'dark', 'height', `cases:${info.id}`]);
  $('lang').value = s.lang ?? 'cpp20'; cases = [...info.samples.map((c) => ({ ...c, sample: true })), ...s[`cases:${info.id}`] ?? []]; if (!cases.length) cases.push({ in: '', want: '' });
  setHeight(s.height ?? 38);
  editor = monaco.editor.create($('code'), {
    value: await code(), language: kind() === 'py' ? 'python' : 'cpp', fontSize: s.font ?? 15, tabSize: 4, minimap: { enabled: false }, automaticLayout: true, scrollBeyondLastLine: false,
    padding: { top: 10 }, wordBasedSuggestions: 'currentDocument', quickSuggestions: true, smoothScrolling: true, fixedOverflowWidgets: true, mouseWheelZoom: true, ariaLabel: `Code for ${info.name}`,
  });
  paint(s.dark ?? matchMedia('(prefers-color-scheme: dark)').matches);
  editor.onDidChangeModelContent(() => { monaco.editor.setModelMarkers(editor.getModel(), 'run', []); $('saved').textContent = ''; clearTimeout(timer); timer = setTimeout(save, 400); });
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => $('submit').click());
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Quote, () => $('run').click());
  editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, save);
  showCases(); editor.focus();
  if (info.file) note('This problem reads and writes files, so Run can’t check it. Submit works.');
  else if (info.interactive) note('This is an interactive problem: it talks to your program, so Run can’t really check it.');
}
const key = () => `code:${info.id}:${kind()}`;
const code = async () => (await get(key())) ?? (await get(`template:${kind()}`)) ?? TEMPLATE[kind()];
async function save() { clearTimeout(timer); timer = null; try { await set(key(), editor.getValue()); $('saved').textContent = 'Saved'; } catch (e) { $('saved').textContent = `Not saved: ${e.message}`; } }
addEventListener('pagehide', () => timer && save()); addEventListener('visibilitychange', () => timer && save());

function paint(dark) { document.documentElement.classList.toggle('dark', dark); monaco.editor.setTheme(dark ? 'vs-dark' : 'vs'); }
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.dark && editor) paint(c.dark.newValue); });
$('dark').onclick = () => set('dark', !document.documentElement.classList.contains('dark'));
const font = (d) => { const v = Math.min(32, Math.max(9, editor.getOption(monaco.editor.EditorOption.fontSize) + d)); editor.updateOptions({ fontSize: v }); set('font', v); };
$('smaller').onclick = () => font(-1); $('bigger').onclick = () => font(1);
let before; $('lang').onfocus = () => { before = kind(); };
$('lang').onchange = async () => {
  set('lang', $('lang').value); if (before === kind()) return;
  const now = editor.getValue(); if (timer) { clearTimeout(timer); timer = null; } await set(`code:${info.id}:${before}`, now); before = kind();
  monaco.editor.setModelLanguage(editor.getModel(), kind() === 'py' ? 'python' : 'cpp'); editor.setValue(await code());
};
$('keep').onclick = async () => { await set(`template:${kind()}`, editor.getValue()); $('menu').open = false; $('saved').textContent = 'New problems will start with this code'; };
$('reset').onclick = async () => { // an ordinary edit, so Ctrl+Z brings your code back
  const text = (await get(`template:${kind()}`)) ?? TEMPLATE[kind()]; $('menu').open = false;
  editor.pushUndoStop(); editor.executeEdits('reset', [{ range: editor.getModel().getFullModelRange(), text }]); editor.pushUndoStop(); editor.focus(); $('saved').textContent = 'Ctrl+Z brings your code back';
};

const setHeight = (v) => document.body.style.setProperty('--below', `${Math.min(80, Math.max(12, v))}%`);
$('split').onpointerdown = (e) => { $('split').setPointerCapture(e.pointerId); let h; $('split').onpointermove = (m) => setHeight(h = 100 - m.clientY / innerHeight * 100); $('split').onlostpointercapture = () => { $('split').onpointermove = null; if (h) set('height', h); }; };
$('split').onkeydown = (e) => { const d = { ArrowUp: 4, ArrowDown: -4 }[e.key]; if (d) { const h = parseFloat(document.body.style.getPropertyValue('--below')) + d; setHeight(h); set('height', h); } };

const show = (which) => { for (const t of ['cases', 'result']) { $(t).hidden = t !== which; $(`t-${t}`).setAttribute('aria-pressed', t === which); } };
$('t-cases').onclick = () => show('cases'); $('t-result').onclick = () => show('result');
const note = (text) => $('result').replaceChildren(el('p', { className: 'soft', textContent: text }));
const chips = (states = []) => cases.map((c, i) => el('button', { className: `chip ${states[i] ?? ''}`, textContent: `Case ${i + 1}`, ariaPressed: i === at }));
const block = (label, ...inside) => el('div', { className: 'block' }, el('h2', { textContent: label }), ...inside);
const keepCases = () => set(`cases:${info.id}`, cases.filter((c) => !c.sample));

function showCases() {
  const c = cases[at], tabs = chips(); tabs.forEach((t, i) => { t.onclick = () => { at = i; showCases(); }; });
  const add = el('button', { className: 'chip', textContent: '+', title: 'Add a test case', ariaLabel: 'Add a test case', onclick: () => { cases.push({ in: c.in, want: '' }); at = cases.length - 1; keepCases(); showCases(); $('cases').querySelector('textarea').select(); } });
  const drop = c.sample ? '' : el('button', { className: 'chip', textContent: 'Remove', onclick: () => { cases.splice(at, 1); if (!cases.length) cases.push({ in: '', want: '' }); at = Math.max(0, at - 1); keepCases(); showCases(); } });
  const field = (name, label, hint) => block(label, el('textarea', { value: c[name], readOnly: !!c.sample, spellcheck: false, ariaLabel: label, placeholder: hint, rows: Math.min(12, Math.max(2, c[name].split('\n').length)), oninput: (e) => { c[name] = e.target.value; keepCases(); } }));
  $('cases').replaceChildren(el('div', { className: 'chips' }, ...tabs, add, drop), field('in', 'Input', 'What your program reads'), field('want', 'Expected output', 'Leave empty to only see what your program prints'));
}

const NAMES = { ok: 'Finished', good: 'All cases passed', wrong: 'Wrong Answer', slow: 'Time Limit Exceeded', memory: 'Memory Limit Exceeded', crash: 'Runtime Error', skipped: 'Not run: the earlier cases took too long' };
$('run').onclick = async () => {
  if ($('run').disabled) return; $('run').disabled = true; save(); show('result'); note('Running…'); monaco.editor.setModelMarkers(editor.getModel(), 'run', []);
  const ran = cases.map((c) => ({ ...c }));
  try {
    const r = await chrome.runtime.sendMessage({ run: { lang: $('lang').value, code: editor.getValue(), tests: ran.map((c) => c.in), ms: info.ms, mb: info.mb } });
    if (r.error) return $('result').replaceChildren(el('h1', { className: 'bad', textContent: 'Couldn’t run' }), el('pre', { textContent: r.error }));
    if (r.compile) return compileError(r.compile);
    r.results.forEach((x, i) => { if (x.state === 'ok' && ran[i].want.trim()) x.state = same(x.out, ran[i].want, info) ? 'good' : 'wrong'; });
    const firstBad = r.results.findIndex((x) => !['ok', 'good'].includes(x.state)); at = firstBad < 0 ? Math.min(at, ran.length - 1) : firstBad;
    const crash = r.results.find((x) => x.line); if (crash) mark([{ line: crash.line, column: 1, message: crash.why }]);
    showCases(); showResult(r.results, ran);
  } catch (e) { note(`Couldn’t run: ${e.message}`); } finally { $('run').disabled = false; }
};
const mark = (list) => monaco.editor.setModelMarkers(editor.getModel(), 'run', list.map(({ line, column, message }) => { const l = Math.min(line, editor.getModel().getLineCount()); return { startLineNumber: l, endLineNumber: l, startColumn: column, endColumn: editor.getModel().getLineMaxColumn(l), message, severity: monaco.MarkerSeverity.Error }; }));
const jump = (line) => el('button', { className: 'link', textContent: `Go to line ${line}`, onclick: () => { editor.revealLineInCenter(line); editor.setPosition({ lineNumber: line, column: 1 }); editor.focus(); } });

function compileError(text) {
  const found = [...text.matchAll(/^main\.cpp:(\d+):(\d+): (?:fatal )?error: (.+)$/gm)].map((m) => ({ line: +m[1], column: +m[2], message: m[3] })); mark(found);
  $('result').replaceChildren(el('h1', { className: 'bad', textContent: 'Compile Error' }), found[0] ? jump(found[0].line) : '', el('pre', { textContent: text.replaceAll('main.cpp:', 'line ') }));
}
function showResult(results, ran) {
  const r = results[at], c = ran[at], all = results.every((x) => ['ok', 'good'].includes(x.state)), passed = results.filter((x) => x.state === 'good').length, state = r.state;
  const tabs = chips(results.map((x) => (['ok', 'skipped'].includes(x.state) ? '' : x.state === 'good' ? 'good' : 'bad'))).slice(0, ran.length); tabs.forEach((t, i) => { t.onclick = () => { at = i; showResult(results, ran); }; });
  const title = all && passed === results.length ? NAMES.good : all ? NAMES.ok : NAMES[results.find((x) => !['ok', 'good'].includes(x.state)).state];
  const wrong = state === 'wrong' ? firstDifference(r.out, c.want, info) : -1;
  const text = (s, bad = -1) => el('pre', {}, ...s.replace(/\n$/, '').split('\n').slice(0, 2000).map((l, i) => el('div', { textContent: l || '\u200b', className: i === bad ? 'differs' : '' })));
  $('result').replaceChildren(
    el('h1', { className: all ? 'good' : 'bad', textContent: title }, el('small', { textContent: state === 'skipped' ? '' : `${r.ms} ms · ${r.mb ? `${r.mb} MB` : ''}` })),
    el('div', { className: 'chips' }, ...tabs),
    state === 'crash' ? el('p', { className: 'why' }, el('span', { textContent: r.why }), r.line ? jump(r.line) : '') : ['slow', 'memory', 'skipped'].includes(state) ? el('p', { className: 'why', textContent: NAMES[state] }) : '',
    state === 'wrong' && info.anyOrder ? el('p', { className: 'soft', textContent: 'This problem may accept more than one answer, so yours can still be right.' }) : '',
    Object.assign(block('Input', text(c.in)), { id: 'given' }), ...(state === 'skipped' ? [] : [block('Your output', text(r.out || '(nothing)', wrong), r.cut ? el('p', { className: 'soft', textContent: 'Cut after 1 MB.' }) : '')]), c.want.trim() ? block('Expected', text(c.want, wrong)) : '', r.err ? block('stderr', text(r.err)) : '');
}

$('submit').onclick = () => { if ($('submit').disabled) return; if (!editor.getValue().trim()) return; $('submit').disabled = true; save(); tell({ submit: { lang: $('lang').value, code: editor.getValue() } }); };
function verdict(v) {
  show('result'); $('submit').disabled = !!v.wait;
  $('result').replaceChildren(el('h1', { className: v.good ? 'good' : v.bad ? 'bad' : '', textContent: v.text }, el('small', { textContent: v.more ?? '' })), v.link?.startsWith(`${CODEFORCES}/`) ? el('p', {}, el('a', { href: v.link, target: '_blank', textContent: 'Open on Codeforces' })) : '', el('p', { id: 'kept', className: 'soft' }));
}

// Suggestions: the everyday C++ and Python names, plus every word already in your code.
const SNIPPETS = { fori: 'for (int ${1:i} = 0; $1 < ${2:n}; $1++) {\n\t$0\n}', forr: 'for (int ${1:i} = ${2:n} - 1; $1 >= 0; $1--) {\n\t$0\n}', fora: 'for (auto &${1:x} : ${2:a}) {\n\t$0\n}', all: '${1:a}.begin(), ${1:a}.end()', vi: 'vector<int> ${1:a}(${2:n});\nfor (auto &x : $1) cin >> x;$0' };
const CPP = 'vector string map set multiset multimap unordered_map unordered_set pair tuple queue deque stack priority_queue array bitset function auto const int long double char bool void return struct typename template using namespace continue break while greater less push_back emplace_back pop_back push pop top front back begin end rbegin rend insert erase find count lower_bound upper_bound size empty clear resize assign first second make_pair make_tuple sort stable_sort reverse unique next_permutation prev_permutation accumulate partial_sum iota fill max min max_element min_element swap abs gcd lcm __gcd __builtin_popcount __builtin_popcountll __builtin_clz __builtin_ctz binary_search nth_element to_string stoi stoll substr getline setprecision fixed numeric_limits INT_MAX INT_MIN LLONG_MAX LLONG_MIN mt19937 cout cin endl long\u00a0long'.split(' ');
const PY = 'def return import from collections heapq bisect math itertools functools deque defaultdict Counter heappush heappop heapify bisect_left bisect_right range len sorted enumerate zip map filter list dict set tuple str int float print input append extend popleft appendleft reversed sum min max abs lru_cache gcd join split strip continue break while lambda True False None'.split(' ');
for (const [language, list] of [['cpp', CPP], ['python', PY]]) monaco.languages.registerCompletionItemProvider(language, { provideCompletionItems(model, position) {
  const w = model.getWordUntilPosition(position), range = { startLineNumber: position.lineNumber, endLineNumber: position.lineNumber, startColumn: w.startColumn, endColumn: w.endColumn }, K = monaco.languages.CompletionItemKind;
  return { suggestions: [...list.map((x) => ({ label: x.replace('\u00a0', ' '), insertText: x.replace('\u00a0', ' '), kind: K.Function, range })), ...(language === 'cpp' ? Object.entries(SNIPPETS).map(([label, insertText]) => ({ label, insertText, kind: K.Snippet, detail: 'snippet', insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet, range })) : [])] };
} });
