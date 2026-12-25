#!/usr/bin/env python3
"""Clean PDF Reader's helper: writes your edits over the PDF you opened. Brave starts it when you press Replace, for this extension only.
In: {path, was: sha256 of the file as it was opened, now: sha256 of the new one}, then {part: base64} until all of it is here, then {end}."""
import base64, hashlib, json, os, shutil, stat, struct, sys, tempfile

def read():
    size = sys.stdin.buffer.read(4)
    if len(size) < 4: raise EOFError('The reader went away')
    return json.loads(sys.stdin.buffer.read(struct.unpack('=I', size)[0]))

def replace():
    m = read(); path = os.path.realpath(m['path'])  # a link stays a link
    if not stat.S_ISREG(os.stat(path).st_mode): raise ValueError('That isn’t a file')
    with open(path, 'rb') as f: old = f.read()
    if hashlib.sha256(old).hexdigest() != m['was'] or b'%PDF' not in old[:1024]: return {'changed': True}
    number, new = tempfile.mkstemp(prefix=os.path.basename(path)[:80] + '.', suffix='.new', dir=os.path.dirname(path))
    try:
        whole = hashlib.sha256()
        with os.fdopen(number, 'wb') as f:
            while 'end' not in (part := read()): data = base64.b64decode(part['part']); whole.update(data); f.write(data)
            f.flush(); os.fsync(f.fileno())
        if whole.hexdigest() != m['now']: raise ValueError('The new file didn’t arrive whole')
        shutil.copymode(path, new); os.replace(new, path)  # all at once: there is never half a file
    except BaseException:
        os.unlink(new); raise
    return {'ok': True}

try: answer = replace()
except Exception as e: answer = {'error': e.strerror if isinstance(e, OSError) and e.strerror else str(e)}
data = json.dumps(answer).encode(); sys.stdout.buffer.write(struct.pack('=I', len(data)) + data); sys.stdout.flush()
