#!/bin/sh
# Run after adding or removing audio files. Writes extension/files.json, the list the extension plays from.
cd "$(dirname "$0")/extension" && python3 -I - <<'PY'
import json, os
exts = ('.mp3', '.m4a', '.aac', '.ogg', '.oga', '.opus', '.wav', '.flac', '.webm')
found = {}
for top in ('music', 'sounds'):
    for folder in sorted(os.listdir(top)):
        names = sorted(f for f in os.listdir(os.path.join(top, folder)) if f.lower().endswith(exts))
        found[f'{top}/{folder}'] = names
        print(f'{top}/{folder}: {len(names)} file(s)')
json.dump(found, open('files.json', 'w'), indent=1, ensure_ascii=False)
PY
