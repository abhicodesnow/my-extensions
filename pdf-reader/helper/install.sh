#!/bin/sh
# Lets Clean PDF Reader's Replace button write to your files, in Brave from the Snap Store. ./install.sh remove takes it out again.
# Nothing runs in the background: Brave starts replace.py when you press Replace.
set -e
here="$(cd "$(dirname "$0")" && pwd)"; name=clean_pdf_reader
helper="${HELPER:-$HOME/snap/brave/common/clean-pdf-reader}"; hosts="${PROFILE:-$HOME/snap/brave/current/.config/BraveSoftware/Brave-Browser}/NativeMessagingHosts"
if [ "$1" = remove ]; then rm "$helper/replace.py" "$hosts/$name.json"; rmdir "$helper"; echo "Removed."; exit; fi
mkdir -p "$helper" "$hosts"; cp "$here/replace.py" "$helper/"; chmod 755 "$helper/replace.py"
# An unpacked extension's id comes from its folder, so run this again if you move it.
python3 - "$(dirname "$here")/extension" "$helper/replace.py" > "$hosts/$name.json" <<'P'
import hashlib, json, sys
i = ''.join(chr(97 + int(c, 16)) for c in hashlib.sha256(sys.argv[1].encode()).hexdigest()[:32])
print(json.dumps({'name': 'clean_pdf_reader', 'description': 'Clean PDF Reader: replace the original file', 'path': sys.argv[2], 'type': 'stdio', 'allowed_origins': [f'chrome-extension://{i}/']}, indent=2))
P
echo "Ready. Reload Clean PDF Reader in brave://extensions."
