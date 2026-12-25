#!/usr/bin/env python3
"""LeetForces' runner: compiles your code and runs it on the samples. systemd starts one for each click on Run, for this extension only, and it ends with the answer.
In: {lang, code, tests: [input], ms, mb}. Out: {compile: errors} or {results: [{state, out, err, ms, mb, line}]}. A message with {save} goes to save.py."""
import json, re, signal, socket, subprocess, sys, tempfile, time
from http.server import BaseHTTPRequestHandler
from pathlib import Path
sys.dont_write_bytecode = True
from save import save

ORIGIN = 'chrome-extension://mfaiiofijdeamblnmibdkkdbpfikldhb'  # browsers write this header themselves, so no web page can pretend
HOST = '127.0.0.1:38418'
READY = Path.home() / '.cache/leetforces'  # bits/stdc++.h, already compiled for C++20
CPP = {'cpp17': '-std=gnu++17', 'cpp20': '-std=gnu++20', 'cpp23': '-std=gnu++23'}
MOST, OUT = 25, 1 << 20  # seconds for one click (the browser gives up at 30), bytes of output for a test
CHECKS = ['-g1', '-O1', '-fsanitize=address,undefined', '-fno-sanitize-recover=all', '-D_GLIBCXX_ASSERTIONS']

def box(work, *cmd, write=False):
    """The command in a sealed box: no internet, none of your files, only the system's programs and the work folder."""
    ready = ['--ro-bind', str(READY), '/ready'] if READY.is_dir() else []
    return ['bwrap', '--unshare-all', '--die-with-parent', '--new-session', '--cap-drop', 'ALL', '--ro-bind', '/usr', '/usr', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64', '--symlink', 'usr/bin', '/bin',
            '--proc', '/proc', '--dev', '/dev', '--size', str(256 << 20), '--tmpfs', '/tmp', *ready, '--bind' if write else '--ro-bind', str(work), '/w', '--chdir', '/w', '--clearenv', '--setenv', 'PATH', '/usr/bin', '--setenv', 'LANG', 'C.UTF-8',
            '--setenv', 'ASAN_OPTIONS', 'detect_leaks=0:handle_abort=1:color=never', '--setenv', 'UBSAN_OPTIONS', 'print_stacktrace=1:color=never', *cmd]

def build(work, lang, to, extra, left):
    """What the compiler complained about, or nothing."""
    try: r = subprocess.run(box(work, 'g++', CPP[lang], '-O2', '-w', '-I/ready', '-DONLINE_JUDGE', '-fdiagnostics-color=never', '-fmax-errors=20', *extra, 'main.cpp', '-o', to, write=True), capture_output=True, text=True, errors='replace', timeout=max(1, left))
    except subprocess.TimeoutExpired: return 'Compiling took too long.'
    return (r.stderr[:20000] or 'The compiler stopped without saying why.') if r.returncode else ''

def run(work, cmd, text, ms, mb, left):
    seconds = min(ms / 1000 * 1.5 + 1, left)  # some room, to tell "a bit too slow" from "never ends"
    limits = ['time', '-q', '-f', '\n@ %U %S %M', 'prlimit', '--core=0', f'--stack={256 << 20}', f'--fsize={OUT * 16}', f'--cpu={int(seconds) + 1}'] + ([f'--as={(mb + 300) << 20}'] if mb else [])
    with tempfile.TemporaryFile() as i, tempfile.TemporaryFile() as o, tempfile.TemporaryFile() as e:
        i.write(text.encode()); i.seek(0); start = time.monotonic()
        p = subprocess.Popen(box(work, *limits, *cmd), stdin=i, stdout=o, stderr=e, start_new_session=True)
        try: code = p.wait(seconds); late = False
        except subprocess.TimeoutExpired: p.kill(); code = p.wait(); late = True
        took = round((time.monotonic() - start) * 1000)
        o.seek(0); e.seek(0); out, err = o.read(OUT + 1), e.read().decode(errors='replace')
    err, _, used = err.rpartition('\n@ ') if '\n@ ' in err else (err, '', '')  # what `time` measured is the last line
    user, system, kb = map(float, used.split()) if used else (0, 0, 0)
    r = {'out': out[:OUT].decode(errors='replace'), 'cut': len(out) > OUT, 'err': err[:20000], 'ms': took if late else round((user + system) * 1000), 'mb': round(kb / 1024, 1), 'state': 'ok'}
    if late or code == 128 + signal.SIGXCPU or r['ms'] > ms: r['state'] = 'slow'
    elif mb and code != 128 + signal.SIGSEGV and (r['mb'] > mb or 'bad_alloc' in err or 'MemoryError' in err): r['state'] = 'memory'
    elif code: r.update(state='crash', code=code, why=WHY.get(code - 128, f'Exit code {code}'))
    return r

WHY = {signal.SIGSEGV: 'Segmentation fault: memory outside an array, or endless recursion', signal.SIGFPE: 'Division by zero', signal.SIGABRT: 'The program stopped itself (abort)', signal.SIGXFSZ: 'Too much output', signal.SIGKILL: 'Killed: it used too much memory', signal.SIGILL: 'Illegal instruction'}

def explain(work, lang, r, text, left):
    """Runs a crashed test again with checks on, to find the line."""
    if lang == 'py':
        lines = re.findall(r'main\.py", line (\d+)', r['err']); r['line'] = int(lines[-1]) if lines else None
        return r.update(why=r['err'].strip().splitlines()[-1][:300]) if r['err'].strip() else None
    start = time.monotonic()
    if left < 6 or build(work, lang, 'checked', CHECKS, left - 2): return
    found = run(work, ['./checked'], text, 4000, 0, left - (time.monotonic() - start))['err']
    if m := re.search(r'main\.cpp:(\d+)', found): r['line'] = int(m[1])
    if m := re.search(r'runtime error: (.+)|AddressSanitizer: ([\w-]+)|(Assertion .+ failed)', found):
        plain = {'heap-buffer-overflow': 'Reading or writing outside an array', 'global-buffer-overflow': 'Reading or writing outside a global array', 'stack-buffer-overflow': 'Reading or writing outside a local array', 'stack-overflow': 'Endless or too deep recursion', 'heap-use-after-free': 'Using memory that was already freed'}
        r['why'] = plain.get(m[2]) or ('Index outside a vector or string' if m[3] and 'size()' in m[3] else m[1] or m[3]) or r['why']

def judge(m):
    end = time.monotonic() + MOST; left = lambda: end - time.monotonic()
    lang, ms, mb = m['lang'], min(max(int(m['ms']), 100), 15000), min(max(int(m['mb']), 16), 1024)
    if lang != 'py' and lang not in CPP: raise ValueError('Unknown language')
    with tempfile.TemporaryDirectory(prefix='leetforces-') as work:
        Path(work, 'main.py' if lang == 'py' else 'main.cpp').write_text(m['code'])
        if lang != 'py' and (wrong := build(work, lang, 'main', [], left())): return {'compile': wrong}
        cmd = ['python3', 'main.py'] if lang == 'py' else ['./main']; results = []
        for text in m['tests'][:50]: results.append(run(work, cmd, text, ms, mb, left()) if left() > 1 else {'state': 'skipped'})
        crashed = next((i for i, r in enumerate(results) if r['state'] == 'crash'), None)
        if crashed is not None: explain(work, lang, results[crashed], m['tests'][crashed], left())
        return {'results': results}

class Click(BaseHTTPRequestHandler):
    def do_POST(self):
        size = int(self.headers.get('Content-Length') or 0)
        if self.headers.get('Host') != HOST or self.headers.get('Origin') != ORIGIN or not 0 < size < 32 << 20: return self.send_error(403)
        try: m = json.loads(self.rfile.read(size)); answer = save(m) if 'save' in m else judge(m)
        except Exception as e: print(repr(e), file=sys.stderr); answer = {'error': f'The runner failed: {e}'}
        data = json.dumps(answer).encode()
        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)
    def log_message(self, *_): pass

if __name__ == '__main__': Click(socket.socket(fileno=0), ('', 0), None)
