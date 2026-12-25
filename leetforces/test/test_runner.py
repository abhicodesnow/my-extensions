"""Tries good, bad and nasty programs on the installed runner. python3 test/test_runner.py"""
import concurrent.futures, json, re, time, urllib.request, urllib.error
from pathlib import Path
ORIGIN = re.search(r"ORIGIN = '(.+?)'", (Path(__file__).parent.parent / 'helper/runner.py').read_text())[1]
def ask(code, tests=('',), lang='cpp20', ms=1000, mb=256, origin=ORIGIN, host=None):
    h = {'Origin': origin, 'Content-Type': 'application/json', **({'Host': host} if host else {})}
    with urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:38418/', json.dumps({'lang': lang, 'code': code, 'tests': list(tests), 'ms': ms, 'mb': mb}).encode(), h), timeout=35) as r: return json.load(r)
TOP = '#include <bits/stdc++.h>\nusing namespace std;\n'
def cpp(body, **k): return ask(TOP + body, **k)
def check(name, ok, got):
    print('ok  ' if ok else 'FAIL', name, '' if ok else json.dumps(got)[:600]); global bad; bad += not ok
bad, jobs = 0, []
s = time.time(); r = cpp('int main(){int w;cin>>w;cout<<(w>2&&w%2==0?"YES":"NO");}', tests=['8\n', '3\n']); took = time.time() - s
check(f'two samples ({took:.1f} s, {r["results"][0]["ms"]} ms, {r["results"][0]["mb"]} MB)', [x['out'] for x in r['results']] == ['YES', 'NO'] and took < 4, r)
jobs.append((lambda: cpp('int main(){\n int x = y;\n}'), lambda r: check('compile error with its line', 'main.cpp:4:10: error' in r.get('compile', ''), r)))
jobs.append((lambda: cpp('int main(){volatile long long i=0;while(1)i++;}'), lambda r: check('endless loop is stopped', r['results'][0]['state'] == 'slow', r)))
jobs.append((lambda: cpp('int main(){vector<int>v(5);\nint i;cin>>i;\ncout<<v[i];v[i]=1;\n*(volatile int*)0=1;}', tests=['3', '9000000']), lambda r: check('index outside a vector: line and reason', r['results'][0].get('line') in (5, 6), r)))
jobs.append((lambda: cpp('int f(int n){volatile char a[1000];a[0]=n;return f(n+1)+a[0];}\nint main(){cout<<f(0);}'), lambda r: check('endless recursion', r['results'][0]['state'] == 'crash' and 'ecursion' in r['results'][0]['why'], r)))
jobs.append((lambda: cpp('int main(){int a;cin>>a;\ncout<<5/a;}', tests=['0']), lambda r: check('division by zero, line 4', r['results'][0].get('line') == 4 and 'ivision by zero' in r['results'][0]['why'], r)))
jobs.append((lambda: cpp('int main(){vector<vector<int>>v;while(1)v.emplace_back(1<<20,7);}', ms=3000), lambda r: check('memory hog is stopped', r['results'][0]['state'] == 'memory', r)))
jobs.append((lambda: cpp('int main(){vector<int>v(50<<20,1);cout<<v.size();}'), lambda r: check('uses 200 of 256 MB, measured', r['results'][0]['state'] == 'ok' and 195 < r['results'][0]['mb'] < 220, r)))
jobs.append((lambda: cpp('int main(){while(1)puts("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");}'), lambda r: check('endless output is cut', r['results'][0].get('cut') and len(r['results'][0]['out']) <= 1 << 20, r['results'][0]['state'])))
jobs.append((lambda: cpp('#include <unistd.h>\nint main(){while(1)fork();}'), lambda r: check('fork bomb ends', r['results'][0]['state'] != 'ok', r)))
jobs.append((lambda: cpp('int main(){ifstream f("/etc/passwd");cout<<filesystem::exists("/home")<<f.good()<<filesystem::exists("/run/user")<<system("python3 -c \'import socket;socket.create_connection((\\"1.1.1.1\\",53),2)\' 2>/dev/null");}', ms=4000), lambda r: check('no files, no internet', r['results'][0]['out'].startswith('000') and r['results'][0]['out'] != '0000', r)))
jobs.append((lambda: ask('#include "/etc/passwd"\nint main(){}'), lambda r: check('the compiler can’t read files either', 'No such file' in r.get('compile', ''), r)))
jobs.append((lambda: ask('n=int(input())\nprint(n*2)', tests=['21'], lang='py'), lambda r: check('Python', r['results'][0]['out'] == '42\n', r)))
jobs.append((lambda: ask('a=[1]\nprint(a[5])', lang='py'), lambda r: check('Python error with its line', r['results'][0].get('line') == 2 and 'IndexError' in r['results'][0]['why'], r)))
jobs.append((lambda: cpp('int main(){print("{}", 5);}', lang='cpp23'), lambda r: check('C++23', r.get('results', [{}])[0].get('out') == '5', r)))
with concurrent.futures.ThreadPoolExecutor(3) as pool:
    for (_, judge), r in zip(jobs, pool.map(lambda j: j[0](), jobs)): judge(r)
for name, k in {'another website': {'origin': 'https://evil.example'}, 'a disguised address': {'host': 'evil.example:38418'}, 'no origin': {'origin': ''}}.items():
    try: r = ask('int main(){}', **k); check(name + ' is refused', False, r)
    except urllib.error.HTTPError as e: check(name + ' is refused', e.code == 403, e.code)
raise SystemExit(f'{bad} failed' if bad else 'all good')
