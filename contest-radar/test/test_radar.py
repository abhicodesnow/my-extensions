"""The alarm script with stand-ins for the sound, the notifications and the sites. python3 test/test_radar.py"""
import json, os, sys, tempfile, threading, time, unittest, urllib.error, urllib.request
from pathlib import Path
tmp = Path(tempfile.mkdtemp()); log = tmp / 'log'
os.environ.update(RADAR_DIR=str(tmp / 'state'), PATH=f'{tmp}:{os.environ["PATH"]}')
sys.dont_write_bytecode = True; sys.path.insert(0, str(Path(__file__).parent.parent / 'alarm'))
import radar
def tool(name, body): p = tmp / name; p.write_text(f'#!/bin/bash\necho "{name} $*" >> {log}\n{body}\n'); p.chmod(0o755)
for n in ('gdbus', 'systemd-run'): tool(n, '')
tool('pw-play', 'exec sleep 1')
tool('wpctl', f'[ "$1" = get-volume ] && cat {tmp}/volume; true')
tool('notify-send', '')
class Box:  # stands in for the notification with buttons
    will = 'stop'
    def __init__(self, title, body): self.answer = None; self.at = time.time() + .5; self.note(f'BOX {title} | {body}')
    def note(self, text): log.open('a').write(text + '\n')
    def look(self): self.answer = self.will if self.will is not None and time.time() > self.at else None
    def close(self): self.note('CLOSED')
RealBox, radar.Box = radar.Box, Box
def answer(text): Box.will = text
def said(): return log.read_text() if log.exists() else ''
NOW = time.time()
def C(i='cf-1', start=3600, site='cf', name='Round 1'): return {'id': i, 'site': site, 'name': name, 'start': int(NOW + start), 'end': int(NOW + start + 7200), 'url': 'https://codeforces.com/contests/1'}

class Test(unittest.TestCase):
    def setUp(self):
        log.unlink(missing_ok=True); (tmp / 'volume').write_text('Volume: 0.80\n'); answer('stop'); radar.stop.clear(); radar.ringing.clear()
        radar.state.update(minutes=30, sites={s: True for s in radar.SITES}, contests=[C()], off=[], done={}, again={}, checked={})
    def test_when(self):
        ids = lambda t: [[c['id'] for c in x] for x in radar.due(NOW + t)]
        self.assertEqual(ids(-13 * 3600), [[], []]); self.assertEqual(ids(-10 * 3600), [['cf-1'], []]); self.assertEqual(ids(-9 * 3600), [[], []], 'the reminder comes once')
        self.assertEqual(ids(1799 - 10), [[], []]); self.assertEqual(ids(1801), [[], ['cf-1']]); self.assertEqual(ids(1900), [[], []], 'rings once')
        radar.state['contests'][0]['start'] += 1800; self.assertEqual(ids(1900), [[], []]); self.assertEqual(ids(3601), [[], ['cf-1']], 'moved: rings again')
    def test_woke_up_late(self):
        self.assertEqual(len(radar.due(NOW + 3600 + 1200)[1]), 1, '20 minutes after the start'); radar.state['done'] = {}; self.assertEqual(radar.due(NOW + 3600 + 1900)[1], [], 'too late')
    def test_off(self):
        radar.act({'contest': 'cf-1', 'on': False}); self.assertEqual(radar.due(NOW + 2000)[1], []); radar.act({'contest': 'cf-1', 'on': True})
        radar.act({'site': 'cf', 'on': False}); self.assertEqual(radar.due(NOW + 2000)[1], []); radar.act({'site': 'cf', 'on': True, 'minutes': 5})
        self.assertEqual(radar.due(NOW + 2000)[1], []); self.assertEqual(len(radar.due(NOW + 3400)[1]), 1)
        radar.act({'minutes': 7, 'contest': '../x', 'site': 'zz'}); self.assertEqual((radar.state['minutes'], radar.state['off']), (5, []))
    def test_restart(self): radar.due(NOW + 2000); radar.state['done'] = {}; radar.load(); self.assertEqual(radar.due(NOW + 2010)[1], [], 'remembered on disk')
    def test_stop(self): radar.ring([C()]); self.assertIn('pw-play', said()); self.assertEqual(radar.state['again'], {})
    def test_snooze(self): answer('snooze'); radar.ring([C()]); self.assertAlmostEqual(list(radar.state['again'].values())[0], time.time() + 600, delta=5); self.assertEqual(len(radar.due(time.time() + 601)[1]), 1)
    def test_open(self): answer('open'); radar.ring([C(), C('cc-2')]); time.sleep(.3); self.assertEqual(said().count('xdg-open https://codeforces.com/contests/1'), 2)
    def loud(self):
        log.unlink(missing_ok=True); radar.ring([C()]); return [l.split('@ ')[-1] for l in said().splitlines() if 'set-volume' in l or 'set-mute' in l or 'pw-play' in l and 'siren.wav' in l and not l.startswith('BOX')]
    def test_volume(self):
        v = tmp / 'volume'; play = lambda x: [i if i[0].isdigit() else 'play' for i in x]
        v.write_text('Volume: 0.20 [MUTED]\n'); self.assertEqual(play(self.loud()), ['0.4', '0', 'play', '0.2', '1'], 'up, unmuted, then back to muted')
        v.write_text('Volume: 0.80\n'); self.assertEqual(play(self.loud()), ['0.4', '0', 'play', '0.8'])
    def test_shut_down_while_ringing(self):
        code = f"import sys; sys.path.insert(0, {str(Path(radar.__file__).parent)!r}); import radar, time; radar.refresh = lambda: True; radar.Box.PLACE = ('no.such', '/no', 'no.such'); radar.act({{'test': True}}); radar.main()"
        p = radar.subprocess.Popen([sys.executable, '-B', '-c', code], env={**os.environ, 'RADAR_PORT': '0'}, stderr=radar.subprocess.DEVNULL); time.sleep(1.5); p.terminate(); self.assertEqual(p.wait(4), 0)
        self.assertEqual([l.split()[-1] for l in said().splitlines() if 'set-volume' in l], ['0.4', '0.8'])
    def test_unanswered(self):
        answer(None); radar.RING_FOR = 1
        try: radar.ring([C()])
        finally: radar.RING_FOR = 300
        self.assertIn('CLOSED', said()); self.assertIn('You missed', said()); self.assertEqual(list(radar.state['again'].values()), [C()['start'] - 300])
    def test_stop_from_browser(self):
        answer(None); radar.start_ringing([C()]); time.sleep(.6); self.assertTrue(radar.view()['ringing']); self.assertFalse(radar.start_ringing([C()])); radar.act({'stop': True}); time.sleep(.8)
        self.assertFalse(radar.view()['ringing']); self.assertNotIn('missed', said()); self.assertEqual(radar.state['again'], {})
    def test_names_are_only_text(self): radar.ring([C(name='--help <b>x</b>')]); self.assertIn('BOX --help <b>x</b>', said()); radar.notify('--help', '<b>x</b>'); self.assertIn('-- --help &lt;b&gt;x&lt;/b&gt;', said()); self.assertRaises(ValueError, radar.contest, 'cf', '1; rm', 'x', 0, 0, '')
    def test_refresh(self):
        old = radar.SOURCES.copy()
        try:
            radar.state['checked'] = {'cf': 1}; radar.SOURCES.update(cf=lambda: [C(), C('cf-9', 9e4, name='Fresh <Round>')], lc=lambda: 1 / 0, cc=lambda: [C('cc-1', 50, 'cc')]); radar.state['contests'].append(C('lc-1', 99, 'lc'))
            self.assertFalse(radar.refresh()); self.assertEqual([c['id'] for c in radar.state['contests']], ['cc-1', 'lc-1', 'cf-1', 'cf-9']); self.assertEqual(said().count('New Codeforces contest'), 1); self.assertIn('Fresh &lt;Round&gt;', said())
            radar.SOURCES['cf'] = lambda: []; radar.refresh(); self.assertNotIn('cf-1', [c['id'] for c in radar.state['contests']], 'cancelled')
        finally: radar.SOURCES.update(old)
    def test_door(self):
        s = radar.ThreadingHTTPServer(('127.0.0.1', 0), radar.Web); threading.Thread(target=s.serve_forever, daemon=True).start()
        def ask(h, body=b'{}'):
            try: return json.load(urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{s.server_port}/', body, h)))
            except urllib.error.HTTPError as e: return e.code
        self.assertEqual(ask({}), 403); self.assertEqual(ask({'X-Contest-Radar': '1', 'Host': 'evil.example'}), 403); self.assertEqual(ask({'X-Contest-Radar': '1'}, b'nope'), 400); self.assertEqual(ask({'X-Contest-Radar': '1'}, b'[]'), 400)
        self.assertEqual(ask({'X-Contest-Radar': '1'}, b'{"minutes": 15}')['minutes'], 15); s.shutdown(); s.server_close()
    def test_real_notification(self):
        a, b = RealBox('Contest Radar check', 'Closes by <itself>'), RealBox('Contest Radar check 2', 'Closes by itself')
        time.sleep(1); a.look(); b.look(); self.assertEqual((a.answer, b.answer), (None, None), 'both wait for an answer')
        a.call('CloseNotification', '(u)', b.number); time.sleep(.5); a.look(); b.look(); self.assertEqual((a.answer, b.answer), (None, ''), 'only the closed one hears it'); b.close(); a.close()
    def test_no_notifications(self):
        class Broken(RealBox): PLACE = ('org.example.Nobody', '/org/example', 'org.example.Nobody')
        radar.Box = Broken; radar.RING_FOR = 1
        try: radar.ring([C()])
        finally: radar.Box = Box; radar.RING_FOR = 300
        self.assertIn('pw-play', said(), 'it rings anyway')
    def test_real_sites(self):
        for site, source in radar.SOURCES.items():
            found = source(); print(f'{radar.SITES[site]}:', [(c['name'], radar.day(c['start'])) for c in found]); self.assertTrue(all(c['end'] > c['start'] > 1.7e9 for c in found))
unittest.main()
