// Which site gets which soundscape. Usage: node rules.test.mjs
import assert from 'node:assert/strict';
import { DEFAULTS, presetFor } from '../extension/presets.js';
const of = (url, rules = DEFAULTS.rules) => presetFor(url, rules, DEFAULTS.presets);
const cases = {
  'https://github.com/a/b/issues': 'coding', 'https://gist.github.com/x': 'coding', 'http://localhost:5173/': 'coding', 'http://127.0.0.1:8000/a': 'coding',
  'https://unix.stackexchange.com/q/1': 'coding', 'https://en.wikipedia.org/wiki/Rain': 'reading', 'https://arxiv.org/abs/1': 'reading',
  'file:///home/me/paper.pdf': 'reading', 'https://example.com/a.PDF?x=1': 'reading', 'https://docs.google.com/document/d/1': 'writing',
  'https://www.notion.so/x': 'writing', 'https://www.figma.com/file/1': 'creative', 'https://in.pinterest.com/': 'creative',
  'https://mail.google.com/mail/u/0': 'admin', 'https://app.slack.com/client': 'admin', 'https://www.amazon.in/dp/1': 'shopping',
  'https://www.youtube.com/watch?v=1': 'media', 'https://music.youtube.com/': 'media', 'https://www.youtube.com/shorts/abc': 'distraction',
  'https://x.com/home': 'distraction', 'https://old.reddit.com/': 'distraction', 'brave://newtab/': 'idle', 'chrome://new-tab-page/': 'idle',
  '': 'idle', 'about:blank': 'idle', 'https://example.com/': 'other', 'chrome://settings/': 'other', 'https://notgithub.com/': 'other',
  'https://www.google.com/search?q=docs.google.com': 'other',
};
for (const [url, want] of Object.entries(cases)) assert.equal(of(url), want, url);
// User rules: path globs, ports, regex, and a broken regex is skipped rather than breaking everything.
const mine = [['/(/', 'media'], ['github.com/*/issues', 'reading'], ['localhost:3000', 'writing'], ['/[?&]focus=1/', 'idle'], ...DEFAULTS.rules];
assert.equal(of('https://github.com/a/b/issues/2', mine), 'reading');
assert.equal(of('https://github.com/a/b/pulls', mine), 'coding');
assert.equal(of('http://localhost:3000/', mine), 'writing');
assert.equal(of('http://localhost:8080/', mine), 'coding');
assert.equal(of('https://example.com/?a=1&focus=1', mine), 'idle');
assert.equal(of('https://github.com/', [['github.com', 'deleted'], ...DEFAULTS.rules]), 'coding', 'a rule naming a deleted soundscape is skipped');
console.log(`ok - ${Object.keys(cases).length + 6} address checks`);
