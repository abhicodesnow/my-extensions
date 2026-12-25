#!/usr/bin/env python3
"""Contest Radar's alarm. Runs in the background, looks up contests, and rings before each one, even with the browser closed.
The browser extension talks to it on 127.0.0.1. Standard library only. Usage: ./install.sh, or python3 radar.py"""
import json, os, re, signal, subprocess, sys, threading, time, urllib.request
from datetime import datetime
from html import escape
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = int(os.environ.get('RADAR_PORT', 38417))
FILE = Path(os.environ.get('RADAR_DIR', Path.home() / '.local/share/contest-radar')) / 'state.json'
SOUND = str(Path(__file__).with_name('siren.wav'))
VOLUME = .4  # the alarm's, whatever the laptop's was
SITES = {'cf': 'Codeforces', 'lc': 'LeetCode', 'cc': 'CodeChef'}
RING_FOR, SNOOZE, LATE = 300, 600, 1800  # seconds: one alarm, a snooze, and how long after the start it's still worth ringing
SOON = 12 * 3600  # the silent reminder: the evening before a morning contest, the morning of an evening one

lock = threading.RLock()
state = {'minutes': 30, 'sites': {s: True for s in SITES}, 'contests': [], 'off': [], 'done': {}, 'again': {}, 'checked': {}}
stop = threading.Event()
ringing = []


# --- where contests come from

def get(url, data=None):
    headers = {'User-Agent': 'contest-radar/1.0', 'Content-Type': 'application/json', 'Referer': url}
    with urllib.request.urlopen(urllib.request.Request(url, data, headers), timeout=20) as r:
        return json.load(r)

def contest(site, key, name, start, end, url):
    if not re.fullmatch(r'[\w-]+', str(key)): raise ValueError(f'odd contest id: {key!r}')
    return {'id': f'{site}-{key}', 'site': site, 'name': str(name)[:150], 'start': int(start), 'end': int(end), 'url': url + str(key)}

def codeforces():
    r = get('https://codeforces.com/api/contest.list?gym=false')
    return [contest('cf', c['id'], c['name'], c['startTimeSeconds'], c['startTimeSeconds'] + c['durationSeconds'], 'https://codeforces.com/contests/')
            for c in r['result'] if c['phase'] in ('BEFORE', 'CODING') and c.get('startTimeSeconds')]

def leetcode():
    r = get('https://leetcode.com/graphql', b'{"query":"{ topTwoContests { title titleSlug startTime duration } }"}')
    return [contest('lc', c['titleSlug'], c['title'], c['startTime'], c['startTime'] + c['duration'], 'https://leetcode.com/contest/') for c in r['data']['topTwoContests']]

def codechef():
    r = get('https://www.codechef.com/api/list/contests/all?sort_by=START&sorting_order=asc&offset=0&mode=all')
    when = lambda s: datetime.fromisoformat(s).timestamp()
    return [contest('cc', c['contest_code'], c['contest_name'], when(c['contest_start_date_iso']), when(c['contest_end_date_iso']), 'https://www.codechef.com/')
            for c in r['present_contests'] + r['future_contests'] if when(c['contest_end_date_iso']) - when(c['contest_start_date_iso']) < 86400]  # the rest are month-long practice events

SOURCES = {'cf': codeforces, 'lc': leetcode, 'cc': codechef}

def refresh():
    """True if every site answered. A site that didn't keeps the contests it had."""
    good = True
    for site, source in SOURCES.items():
        try: found = source()
        except Exception as e:
            print(f'{SITES[site]}: {e!r}', file=sys.stderr); good = False; continue
        with lock:
            known, first = {c['id'] for c in state['contests']}, site not in state['checked']
            state['contests'] = sorted([c for c in state['contests'] if c['site'] != site] + found, key=lambda c: c['start'])
            state['checked'][site] = int(time.time())
            save()
        if site == 'cf' and not first and state['sites']['cf']:
            for c in found:
                if c['id'] not in known: notify('New Codeforces contest', f"{c['name']}\n{day(c['start'])}")
    return good


# --- when to ring

def save():
    now = time.time()
    state['contests'] = [c for c in state['contests'] if c['end'] > now]
    for k in ('done', 'again'): state[k] = {i: t for i, t in state[k].items() if t > now - 14 * 86400}
    FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = FILE.with_suffix('.tmp'); tmp.write_text(json.dumps(state)); tmp.replace(FILE)

def key(c): return f"{c['id']}@{c['start']}"  # a contest that is moved rings again
def wanted(c): return state['sites'][c['site']] and c['id'] not in state['off']

def due(now):
    """What is due now, as (contests for the silent reminder, contests to ring for). Each is given once."""
    soon, ring = [], []
    with lock:
        for c in filter(wanted, state['contests']):
            k, at = key(c), c['start'] - state['minutes'] * 60
            if k + '/soon' not in state['done'] and c['start'] - SOON <= now < at - 1800: soon.append(c); state['done'][k + '/soon'] = now
            again = state['again'].get(k)
            if now < c['start'] + LATE and ((again and again <= now) or (k not in state['done'] and at <= now)):
                ring.append(c); state['done'][k] = now; state['again'].pop(k, None)
        if soon or ring: save()
    return soon, ring

def day(t): return datetime.fromtimestamp(t).strftime('%a %d %b, %I:%M %p').replace(', 0', ', ')
def away(t):
    m = round((t - time.time()) / 60)
    return 'starts now' if m == 0 else f'started {-m} min ago' if m < 0 else f'starts in {m} min'


# --- the alarm itself

def run(*cmd): return subprocess.run(cmd, capture_output=True, text=True).stdout
def notify(title, body): run('notify-send', '-a', 'Contest Radar', '-i', 'alarm-symbolic', '--', title, escape(body))

class Box:
    """A notification that stays, with buttons. Asks GNOME directly: notify-send 0.8.8 wrongly says it can't do buttons."""
    PLACE = ('org.freedesktop.Notifications', '/org/freedesktop/Notifications', 'org.freedesktop.Notifications')
    def __init__(self, title, body):
        self.answer = None  # then the button's name, or '' when it was closed
        self.bus = None
        try:
            from gi.repository import Gio, GLib
            self.context = GLib.MainContext.new(); self.context.push_thread_default()  # so the answers arrive in this thread
            self.bus, self.Variant = Gio.bus_get_sync(Gio.BusType.SESSION), GLib.Variant
            self.number = None
            self.ears = [self.bus.signal_subscribe(self.PLACE[0], self.PLACE[2], name, self.PLACE[1], None, Gio.DBusSignalFlags.NONE, self.heard) for name in ('ActionInvoked', 'NotificationClosed')]
            buttons = ['open', 'Open contest', 'snooze', 'Snooze 10 min', 'stop', 'Stop']
            self.number = self.call('Notify', '(susssasa{sv}i)', 'Contest Radar', 0, 'alarm-symbolic', title, escape(body), buttons, {'urgency': GLib.Variant('y', 2)}, 0)[0]
        except Exception as e: print(f'notification: {e!r}', file=sys.stderr)  # it still rings; the extension can stop it
    def call(self, method, kinds, *values): return self.bus.call_sync(*self.PLACE, method, self.Variant(kinds, values), None, 0, 5000, None).unpack()
    def heard(self, bus, sender, path, interface, name, values):
        number, what = values.unpack()
        if number == self.number and self.answer is None: self.answer = what if name == 'ActionInvoked' else ''
    def look(self):
        while self.bus and self.context.iteration(False): pass
    def close(self):
        if not self.bus: return
        for ear in self.ears: self.bus.signal_unsubscribe(ear)
        try: self.call('CloseNotification', '(u)', self.number)
        except Exception: pass  # already gone
        self.context.pop_thread_default()

def ring(contests):
    """Sound and a notification that stays, until you answer it. Unanswered, it rings once more 5 minutes before the start."""
    title = ' + '.join(c['name'] for c in contests)
    body = '\n'.join(f"{SITES[c['site']]}: {away(c['start'])}" for c in contests)
    box = Box(title, body)
    volume = run('wpctl', 'get-volume', '@DEFAULT_AUDIO_SINK@')  # "Volume: 0.46 [MUTED]"
    level = float((re.search(r'[\d.]+', volume) or ['1'])[0])
    run('wpctl', 'set-volume', '@DEFAULT_AUDIO_SINK@', str(VOLUME)); run('wpctl', 'set-mute', '@DEFAULT_AUDIO_SINK@', '0')
    end, player = time.time() + RING_FOR, None
    try:
        while time.time() < end and not stop.is_set() and box.answer is None:
            if not player or player.poll() is not None: player = subprocess.Popen(['pw-play', '--volume', '1', SOUND], stderr=subprocess.DEVNULL); began = time.time()
            stop.wait(.2); box.look()
            if player.poll() is not None and time.time() - began < .3: stop.wait(2)  # no sound device: don't spin
    finally:
        if player: player.terminate(); player.wait()
        run('wpctl', 'set-volume', '@DEFAULT_AUDIO_SINK@', str(level))
        if 'MUTED' in volume: run('wpctl', 'set-mute', '@DEFAULT_AUDIO_SINK@', '1')
    answer, answered = box.answer, box.answer is not None
    box.close()
    if answer == 'open':
        # In its own scope, so restarting this service never closes the browser.
        for c in contests: subprocess.Popen(['systemd-run', '--user', '--scope', '--collect', '--quiet', 'xdg-open', c['url']])
    with lock:
        for c in contests:
            if c['id'] == 'test': continue
            if answer == 'snooze': state['again'][key(c)] = time.time() + SNOOZE
            elif not answered and not stop.is_set() and time.time() < c['start'] - 300: state['again'][key(c)] = c['start'] - 300
        save()
    if not answered and not stop.is_set(): notify('You missed a contest alarm', f'{title}\n{body}')

def start_ringing(contests):
    with lock:
        if ringing: return False
        ringing.extend(contests); stop.clear()
    def work():
        try: ring(contests)
        except Exception as e: print(f'alarm: {e!r}', file=sys.stderr)
        finally: ringing.clear()
    threading.Thread(target=work, daemon=True).start()
    return True


# --- the extension's side

def view():
    with lock:
        return {'minutes': state['minutes'], 'sites': state['sites'], 'checked': state['checked'], 'ringing': bool(ringing),
                'contests': [{**c, 'on': c['id'] not in state['off'], 'again': state['again'].get(key(c))} for c in state['contests'] if c['end'] > time.time()]}

def act(m):
    with lock:
        if m.get('minutes') in (5, 10, 15, 30, 60, 120): state['minutes'] = m['minutes']
        if m.get('site') in SITES: state['sites'][m['site']] = bool(m.get('on'))
        if any(c['id'] == m.get('contest') for c in state['contests']):
            state['off'] = [i for i in state['off'] if i != m['contest']] + ([] if m.get('on') else [m['contest']])
        save()
    if m.get('stop'): stop.set()
    if m.get('test'): start_ringing([{'id': 'test', 'site': 'cf', 'name': 'Test alarm', 'start': time.time() + 1800, 'end': 0, 'url': 'https://codeforces.com/contests'}])

class Web(BaseHTTPRequestHandler):
    def do_POST(self):
        # A website can't add this header without asking first (and gets no answer), nor use this address under its own name.
        if self.headers.get('X-Contest-Radar') != '1' or self.headers.get('Host', '').split(':')[0] != '127.0.0.1': return self.send_error(403)
        try: act(json.loads(self.rfile.read(min(int(self.headers.get('Content-Length', 0)), 10000)) or '{}'))
        except (ValueError, AttributeError): return self.send_error(400)
        out = json.dumps(view()).encode()
        self.send_response(200); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(out))); self.end_headers(); self.wfile.write(out)
    def log_message(self, *a): pass

def load():
    try: saved = json.loads(FILE.read_text())
    except (OSError, ValueError): return
    state.update({k: v for k, v in saved.items() if k in state})

def look():  # by the clock on the wall, so it also catches up after the laptop slept
    after = 0
    while True:
        if time.time() >= after:
            good = refresh(); now = time.time()
            near = any(0 < c['start'] - now < 2 * 3600 for c in state['contests'])  # Codeforces sometimes moves a start at the last minute
            after = now + (60 if not good and not state['checked'] else 600 if near or not good else 1800)
        time.sleep(5)

def leave(*_):
    stop.set()  # an alarm that is ringing puts the volume back first
    for _ in range(30):
        if not ringing: break
        time.sleep(.1)
    os._exit(0)

def main():
    signal.signal(signal.SIGTERM, leave)
    load()
    server = ThreadingHTTPServer(('127.0.0.1', PORT), Web)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    threading.Thread(target=look, daemon=True).start()
    while True:
        if not ringing:  # one alarm at a time; the others wait their turn
            soon, now = due(time.time())
            for c in soon: notify(f"{SITES[c['site']]} contest coming up", f"{c['name']}\n{day(c['start'])}")
            if now and not start_ringing(now):  # a test alarm got in first
                with lock: state['again'].update({key(c): time.time() for c in now})
        time.sleep(2)

if __name__ == '__main__': main()
