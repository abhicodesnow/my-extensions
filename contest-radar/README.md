# Contest Radar

Codeforces, LeetCode and CodeChef contests, with an alarm on the laptop before each one.

- **`alarm/radar.py`** runs in the background from login. It checks the three sites every 30 minutes (every 10 when a contest is near) and works with the browser closed.
  - New Codeforces contest announced: a notification.
  - 12 hours before any contest: a silent notification.
  - 30 minutes before (you choose): the alarm. It sounds for up to 5 minutes, with **Open contest**, **Snooze 10 min** and **Stop**. Unanswered, it rings once more 5 minutes before the start.
  - It's a siren (`siren.wav`) at 40% volume, whatever the volume was, even muted (`VOLUME` in `radar.py`). The volume is put back afterwards.
  - After sleep, it still rings up to 30 minutes past the start. It can't wake a sleeping laptop.
- **`extension/`** shows the contests with a countdown on the icon, a bell per contest, which sites to follow, when to ring, and Test alarm. It only talks to the script, on `127.0.0.1:38417`; websites are refused.

## Install

The alarm is for Linux with systemd, PipeWire and desktop notifications.

1. `alarm/install.sh` starts the script now and at every login (`alarm/install.sh remove` undoes it). After changing `radar.py` or moving this folder, run it again.
2. `brave://extensions` → Load unpacked → `extension/`.

Log: `journalctl --user -u contest-radar`. Saved data: `~/.local/share/contest-radar/state.json`.

## Test

`cd test && npm install && npm test` (`CHROME=/snap/bin/brave` for Brave). It shows two brief, silent notifications.
