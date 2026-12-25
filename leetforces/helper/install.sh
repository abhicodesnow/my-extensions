#!/bin/sh
# Lets LeetForces run your code on this laptop. Nothing runs until you press Run. ./install.sh remove takes it out again.
set -e
cd "$(dirname "$0")"; dir="$HOME/.config/systemd/user"; ready="$HOME/.cache/leetforces"
if [ "$1" = remove ]; then systemctl --user disable --now leetforces.socket; rm -f "$dir/leetforces.socket" "$dir/leetforces@.service"; rm -rf "$ready"; systemctl --user daemon-reload; echo "Removed."; exit; fi
for need in g++ bwrap python3 time; do [ -x /usr/bin/$need ] || { echo "Missing: $need. Install it with: sudo apt install g++ bubblewrap python3 time"; exit 1; }; done
# bits/stdc++.h compiled once, so that Run takes about 1 second instead of 3
mkdir -p "$ready/bits" "$dir"; echo '#include <bits/stdc++.h>' | g++ -std=gnu++20 -O2 -w -DONLINE_JUDGE -x c++ -E -H - 2>&1 >/dev/null | sed -n 's/^\. //p' | head -1 | { read -r header; g++ -std=gnu++20 -O2 -w -DONLINE_JUDGE -x c++-header "$header" -o "$ready/bits/stdc++.h.gch"; }
sed "s|%h/Documents/leetforces/helper|$PWD|" leetforces@.service > "$dir/leetforces@.service"; cp leetforces.socket "$dir/"
systemctl --user daemon-reload; systemctl --user enable leetforces.socket; systemctl --user restart leetforces.socket
systemctl --user is-active leetforces.socket
