#!/bin/sh
# Starts the alarm now and at every login. ./install.sh remove takes it out again.
set -e
unit=contest-radar.service; dir="$HOME/.config/systemd/user"
if [ "$1" = remove ]; then systemctl --user disable --now $unit; rm "$dir/$unit"; systemctl --user daemon-reload; echo "Removed."; exit; fi
cd "$(dirname "$0")"; mkdir -p "$dir"; sed "s|%h/Documents/contest-radar/alarm|$PWD|" $unit > "$dir/$unit"
systemctl --user daemon-reload; systemctl --user enable $unit; systemctl --user restart $unit; sleep 1
systemctl --user is-active $unit
