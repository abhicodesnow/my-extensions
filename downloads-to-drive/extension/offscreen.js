// The downloaded file itself, read from disk. Only XMLHttpRequest can open file: links, and only with "Allow access to file URLs" on.
function fromDisk({ path, size }) {
  return new Promise((done) => {
    const x = new XMLHttpRequest();
    x.open('GET', `file://${path.split('/').map(encodeURIComponent).join('/')}`);
    x.responseType = 'blob';
    x.onload = () => done(x.response && (size <= 0 || x.response.size === size) ? x.response : null);
    x.onerror = () => done(null);
    x.send();
  });
}

// If it isn't there any more, or can't be read: the same link again, with your cookies, as long as it gives a file of the same size.
async function fromLink({ url, size, disk }) {
  const hint = disk ? 'The file is no longer in its download folder, and' : 'Turn on "Allow access to file URLs" in this extension\'s details and Retry:';
  if (url.startsWith('blob:')) throw new Error(`${hint} it has no link to fetch it from`);
  let r;
  try { r = await fetch(url, { credentials: 'include' }); } catch { throw new Error(`${hint} its link doesn't work`); }
  if (!r.ok) throw new Error(`${hint} its link says ${r.status}`);
  const file = await r.blob();
  if (size > 0 && file.size !== size) throw new Error(`${hint} its link now gives a different file`);
  return file;
}

async function driveError(r) {
  const body = await r.json().catch(() => ({}));
  return new Error(`Drive said: ${body.error?.message || r.status}`);
}

async function run({ name, mime, parent, token, ...from }) {
  const file = (from.disk && await fromDisk(from)) || await fromLink(from);
  const auth = { Authorization: `Bearer ${token}` };
  const start = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=webViewLink', {
    method: 'POST',
    headers: { ...auth, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': mime || 'application/octet-stream' },
    body: JSON.stringify({ name, parents: [parent] }),
  });
  if (!start.ok) throw await driveError(start);
  const done = await fetch(start.headers.get('Location'), { method: 'PUT', headers: auth, body: file });
  if (!done.ok) throw await driveError(done);
  return { link: (await done.json()).webViewLink };
}

chrome.runtime.onMessage.addListener(({ job }) => {
  if (!job) return;
  run(job).then(r => r, e => ({ error: e.message }))
    .then(r => chrome.runtime.sendMessage({ done: { id: job.id, ...r } }));
});
