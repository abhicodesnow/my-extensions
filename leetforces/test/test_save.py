"""Saves solutions to a throwaway repo with a throwaway 'GitHub'. python3 test/test_save.py"""
import json, os, subprocess, sys, tempfile, time
from pathlib import Path
sys.dont_write_bytecode = True; sys.path.insert(0, str(Path(__file__).parent.parent / 'helper')); import save as S
G = lambda d, *a: subprocess.run(['git', '-C', str(d), *a], capture_output=True, text=True, check=True).stdout.strip()
P = {'round': '2050', 'index': 'C', 'name': 'Uninteresting | Number', 'url': 'https://codeforces.com/contest/2050/problem/C', 'lang': 'cpp20', 'code': 'int main(){}\n', 'rating': 1200, 'tags': ['dp', 'math']}
with tempfile.TemporaryDirectory(dir=os.environ['XDG_RUNTIME_DIR'], prefix='leetforces-test-77') as t:
    m = {'test': int(Path(t).name.split('-')[-1]) if Path(t).name.split('-')[-1].isdigit() else 0}; repo, hub = Path(t, 'repo'), Path(t, 'hub'); S.REPO = repo; m = {}
    subprocess.run(['git', 'init', '-q', '--bare', '-b', 'main', hub], check=True); subprocess.run(['git', 'clone', '-q', hub, repo], check=True, capture_output=True); G(repo, 'checkout', '-q', '-B', 'main'); G(repo, 'config', 'user.name', 't'); G(repo, 'config', 'user.email', 't@example.com')
    r = S.save({**m, 'save': P}); assert r['pushed'], r; assert G(hub, 'show', 'main:solutions/2050C-uninteresting-number.cpp') == 'int main(){}'; assert G(hub, 'log', '-1', '--format=%s', 'main') == 'Solve 2050C. Uninteresting Number (1200)'
    S.save({**m, 'save': P}); assert G(hub, 'rev-list', '--count', 'main') == '1', 'the same code twice is one commit'
    (repo / 'README.md').write_text((repo / 'README.md').read_text().replace('My accepted solutions.', 'My own words.') + 'And more.\n')
    r = S.save({**m, 'hold': True, 'save': {**P, 'round': '4', 'index': 'A', 'name': 'Watermelon', 'rating': 800, 'lang': 'py', 'code': 'x'}}); assert r['saved'] and not r['pushed'] and G(hub, 'rev-list', '--count', 'main') == '1', 'held back during a contest'
    other = Path(t, 'other'); subprocess.run(['git', 'clone', '-q', hub, other], check=True); (other / 'x').write_text('x'); G(other, 'add', 'x'); G(other, '-c', 'user.name=o', '-c', 'user.email=o@example.com', 'commit', '-q', '-m', 'on the website'); G(other, 'push', '-q')
    (repo / '.git/leetforces-asked').touch(); r = S.save({**m, 'save': {'sync': True}}); assert r['pushed'], r; assert G(hub, 'rev-list', '--count', 'main') == '3', 'sent later, on top of a change made on GitHub'
    text = G(hub, 'show', 'main:README.md'); assert 'My own words.' in text and text.endswith('And more.') and text.index('4A. Watermelon') < text.index('2050C. Uninteresting') and '**dp** (2)' in text and '**2 solved**' in text, text
    S.save({**m, 'save': {**P, 'lang': 'py', 'code': 'print(1)'}}); assert set(json.loads((repo / S.LIST).read_text())['2050C']['files']) == {'cpp', 'py'}
    S.save({**m, 'save': {**P, 'round': '2305', 'index': 'A', 'name': 'New one', 'rating': None, 'tags': []}}); (repo / '.git/leetforces-asked').unlink()
    S.urllib.request.urlopen = lambda *a, **k: __import__('io').BytesIO(json.dumps({'result': {'problems': [{'contestId': 2305, 'index': 'A', 'rating': 900, 'tags': ['greedy']}]}}).encode()); S.save({**m, 'save': {'sync': True}}); assert '| 900 | [2305A. New one]' in G(hub, 'show', 'main:README.md'), 'the rating arrives later'
    S.save({**m, 'save': {**P, 'round': '7', 'solved': '2026-01-02'}}); assert json.loads((repo / S.LIST).read_text())['7C']['solved'] == '2026-01-02'; assert S.save({**m, 'save': {'have': True}})['have']['2050C'] == ['cpp', 'py']
    G(repo, 'remote', 'set-url', 'origin', str(Path(t, 'gone'))); r = S.save({**m, 'save': {**P, 'code': 'int main(){return 0;}'}}); assert r['saved'] and not r['pushed'] and r['why'], 'offline: kept here'
    for bad in ({'index': '../x'}, {'round': '1/../../x'}, {'lang': 'sh'}, {'url': 'https://evil.example/x'}, {'code': ''}):
        try: S.save({**m, 'save': {**P, **bad}}); raise SystemExit(f'accepted {bad}')
        except ValueError: pass
    assert sorted(x.name for x in repo.iterdir()) == ['.git', 'README.md', 'problems.json', 'solutions', 'x']
print('all good')
