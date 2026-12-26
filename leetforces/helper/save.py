#!/usr/bin/env python3
"""Keeps your accepted solutions in ~/Documents/codeforces-solutions and on GitHub, with this laptop's own GitHub sign-in (gh). The runner calls it."""
import fcntl, json, os, re, subprocess, time, urllib.request
from pathlib import Path

REPO, LIST = Path.home() / 'Documents/codeforces-solutions', 'problems.json'
START, END = '<!-- LeetForces writes everything below -->', '<!-- until here; the rest is yours -->'
EXT = {'cpp17': 'cpp', 'cpp20': 'cpp', 'cpp23': 'cpp', 'py': 'py'}

def git(repo, *args, wait=8):
    return subprocess.run(['git', '-C', str(repo), *args], capture_output=True, text=True, timeout=wait, env={**os.environ, 'GIT_TERMINAL_PROMPT': '0'})
def done(r):
    if r.returncode: raise RuntimeError((r.stderr or r.stdout).strip()[-300:])
    return r.stdout.strip()

def clean(m):
    """Only what we expect: this comes from a web page."""
    if not (re.fullmatch(r'\d{1,7}', m['round']) and re.fullmatch(r'[A-Za-z]\w{0,3}', m['index']) and m['lang'] in EXT and re.fullmatch(r'https://codeforces\.com/[\w/-]{1,120}', m['url'])): raise ValueError('That isn’t a Codeforces problem')
    if not 0 < len(m['code']) < 1 << 20: raise ValueError('No code to save')
    text = lambda s, n: re.sub(r'\s+', ' ', re.sub(r'[\\`|<>\[\]*_#]', ' ', str(s))).strip()[:n]
    return {**m, 'name': text(m['name'], 120), 'tags': [text(t, 40) for t in m.get('tags', [])[:20]], 'rating': m['rating'] if type(m.get('rating')) is int and 0 < m['rating'] < 5000 else None,
            'solved': m['solved'] if re.fullmatch(r'\d{4}-\d\d-\d\d', str(m.get('solved'))) else time.strftime('%F')}

def readme(repo, problems):
    order = sorted(problems.items(), key=lambda p: (p[1]['rating'] or 9999, p[0]))
    links = lambda p: ' '.join(f"[{'Python' if e == 'py' else 'C++'}](solutions/{f})" for e, f in p['files'].items())
    out = [START, '', f'**{len(problems)} solved**', '', '## By rating', '', '| Rating | Problem | Topics | Solution | Solved |', '|---|---|---|---|---|']
    out += [f"| {p['rating'] or 'not rated yet'} | [{k}. {p['name']}]({p['url']}) | {', '.join(p['tags'])} | {links(p)} | {p['solved']} |" for k, p in order]
    out += ['', '## By topic', '']
    for t in sorted({t for p in problems.values() for t in p['tags']}):
        have = [(k, p) for k, p in order if t in p['tags']]; out.append(f"- **{t}** ({len(have)}): " + ', '.join(f"[{k}](solutions/{next(iter(p['files'].values()))})" for k, p in have))
    file = repo / 'README.md'; old = file.read_text() if file.exists() else '# Codeforces solutions\n\nMy accepted solutions.\n\n' + START + END + '\n'
    before, _, rest = old.partition(START); file.write_text(before + '\n'.join(out + ['', END]) + (rest.partition(END)[2] or '\n'))

def fresh(repo, problems):
    """New problems get their rating and topics days after the contest: looks once a day while one is missing."""
    asked = repo / '.git/leetforces-asked'
    want = {k for k, p in problems.items() if not p['rating'] and '/gym/' not in p['url'] and '/group/' not in p['url'] and p['solved'] > time.strftime('%F', time.localtime(time.time() - 30 * 86400))}
    if not want or asked.exists() and time.time() - asked.stat().st_mtime < 86400: return False
    asked.touch(); found = False
    try:
        with urllib.request.urlopen('https://codeforces.com/api/problemset.problems', timeout=8) as r: rows = json.load(r)['result']['problems']
    except (OSError, ValueError, KeyError): return False
    for x in rows:
        k = f"{x.get('contestId')}{x['index']}"
        if k in want and x.get('rating'): problems[k].update(rating=x['rating'], tags=x['tags']); found = True
    return found

def commit(repo, message, *files):
    done(git(repo, 'add', '--', *files))
    if git(repo, 'diff', '--cached', '--quiet').returncode: done(git(repo, 'commit', '-q', '-m', message))

def push(repo):
    if git(repo, 'push', '-q', 'origin', 'HEAD', wait=10).returncode: # changed on GitHub meanwhile?
        if (r := git(repo, 'pull', '-q', '--rebase', '--autostash', 'origin', 'main', wait=8)).returncode: git(repo, 'rebase', '--abort'); done(r)
        done(git(repo, 'push', '-q', 'origin', 'HEAD', wait=8))

def save(m):
    """{save: {round, index, name, url, lang, code, rating, tags}} or {save: {sync: true}} or {save: {have: true}}; hold: keep it on this laptop for now. Out: {saved, pushed, url}, {have: {problem: [cpp, py]}} or {error}."""
    s, repo = m['save'], REPO
    if 'test' in m: repo = Path(os.environ['XDG_RUNTIME_DIR'], f"leetforces-test-{int(m['test'])}/repo")
    if not (repo / '.git').is_dir(): return {'error': 'To save solutions on GitHub, run helper/github.sh in the leetforces folder once.'}
    with open(repo / '.git/leetforces.lock', 'w') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        problems = json.loads((repo / LIST).read_text()) if (repo / LIST).exists() else {}
        if s.get('have'): return {'have': {k: list(p['files']) for k, p in problems.items()}}
        write = lambda: ((repo / LIST).write_text(json.dumps(problems, indent=1, ensure_ascii=False) + '\n'), readme(repo, problems))
        file = ''
        if not s.get('sync'):
            s = clean(s); key, ext = s['round'] + s['index'], EXT[s['lang']]; old = problems.get(key, {'files': {}, 'solved': s['solved'], 'rating': None, 'tags': []})
            file = old['files'].get(ext) or f"{key}-{re.sub(r'[\W_]+', '-', s['name'].lower()).strip('-')[:80]}.{ext}"
            (repo / 'solutions').mkdir(exist_ok=True); (repo / 'solutions' / file).write_text(s['code'])
            problems[key] = {'name': s['name'], 'rating': s['rating'] or old['rating'], 'tags': s['tags'] or old['tags'], 'url': s['url'], 'files': {**old['files'], ext: file}, 'solved': old['solved']}
            write(); commit(repo, f"Solve {key}. {s['name']}" + (f" ({problems[key]['rating']})" if problems[key]['rating'] else ''), f'solutions/{file}', LIST, 'README.md')
        elif fresh(repo, problems): write(); commit(repo, 'Add ratings and topics of new problems', LIST, 'README.md')
        home = re.sub(r'\.git$', '', done(git(repo, 'remote', 'get-url', 'origin'))); answer = {'saved': True, 'pushed': False, 'url': f'{home}/blob/main/solutions/{file}' if file and home.startswith('https://github.com/') else home}
        if m.get('hold'): return answer
        try: push(repo); answer['pushed'] = True
        except (RuntimeError, subprocess.TimeoutExpired) as e: answer['why'] = str(e)[:300]
        return answer
