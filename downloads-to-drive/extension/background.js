// Watches downloads and hands finished ones to offscreen.html, which reads the file and uploads it.
const API = 'https://www.googleapis.com';
const FOLDER = 'Browser Downloads';

const local = chrome.storage.local;
const session = chrome.storage.session; // the access token lives only in memory

class DriveError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function signIn(interactive) {
  const { clientId, email } = await local.get(['clientId', 'email']);
  if (!clientId) throw new DriveError('Add your Client ID first');
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.search = new URLSearchParams({
    client_id: clientId,
    response_type: 'token',
    redirect_uri: chrome.identity.getRedirectURL(),
    scope: 'https://www.googleapis.com/auth/drive.file', // only files this extension makes
    // You have two Google accounts, so silent renewals name the one you picked.
    ...(interactive ? { prompt: 'select_account' } : { prompt: 'none', login_hint: email || '' }),
  });
  let back;
  try {
    back = await chrome.identity.launchWebAuthFlow({ url: url.href, interactive });
  } catch (e) {
    throw new DriveError(interactive ? `Sign-in didn't finish: ${e.message}` : 'Signed out. Open the extension and click Reconnect');
  }
  const p = new URLSearchParams(new URL(back).hash.slice(1));
  if (!p.get('access_token')) throw new DriveError(interactive ? `Google said: ${p.get('error')}` : 'Signed out. Open the extension and click Reconnect');
  const auth = { token: p.get('access_token'), expires: Date.now() + (Number(p.get('expires_in')) - 120) * 1000 };
  await session.set({ auth });
  return auth.token;
}

async function token() {
  const { auth } = await session.get('auth');
  return auth?.expires > Date.now() ? auth.token : signIn(false);
}

async function api(path, init = {}) {
  const r = await fetch(API + path, { ...init, headers: { Authorization: `Bearer ${await token()}`, ...init.headers } });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new DriveError(`Drive said: ${body.error?.message || r.status}`, r.status);
  return body;
}

let folderJob = null; // so downloads finishing together share one folder
function folder() {
  return folderJob ??= (async () => {
    const { folderId } = await local.get('folderId');
    if (folderId) {
      try {
        if (!(await api(`/drive/v3/files/${folderId}?fields=trashed`)).trashed) return folderId;
      } catch (e) { if (e.status !== 404) throw e; }
    }
    const made = await api('/drive/v3/files?fields=id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: FOLDER, mimeType: 'application/vnd.google-apps.folder' }),
    });
    await local.set({ folderId: made.id });
    return made.id;
  })().finally(() => { folderJob = null; });
}

let creating = null;
async function offscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  await (creating ??= chrome.offscreen.createDocument({
    url: 'offscreen.html', reasons: ['BLOBS'], justification: 'Read finished downloads and upload them to Drive',
  }).finally(() => { creating = null; }));
}

// The list in the popup: newest first, last 30.
let writing = Promise.resolve();
function note(id, change) {
  return writing = writing.then(async () => {
    const { uploads = [] } = await local.get('uploads');
    const old = uploads.find(u => u.id === id);
    const list = [{ ...old, id, ...change, time: Date.now() }, ...uploads.filter(u => u !== old)].slice(0, 30);
    await local.set({ uploads: list });
    const { seen = 0 } = await local.get('seen'); // set when you open the popup
    const busy = list.filter(u => u.status === 'uploading').length;
    const failed = list.some(u => u.status === 'failed' && u.time > seen);
    chrome.action.setBadgeBackgroundColor({ color: busy ? '#1a73e8' : '#c5221f' });
    chrome.action.setBadgeText({ text: busy ? String(busy) : failed ? '!' : '' });
  });
}

async function upload(id) {
  const [item] = await chrome.downloads.search({ id });
  if (!item) return note(id, { status: 'failed', error: 'It\'s no longer in the browser\'s download list. Upload it by hand' });
  const name = item.filename.split(/[\\/]/).pop();
  await note(id, { name, status: 'uploading', error: null, link: null });
  try {
    const job = { id, path: item.filename, disk: await chrome.extension.isAllowedFileSchemeAccess(), url: item.finalUrl || item.url, size: item.fileSize, name, mime: item.mime, parent: await folder(), token: await token() };
    await offscreen();
    chrome.runtime.sendMessage({ job }).catch(() => {}); // the answer comes back later as { done }
  } catch (e) {
    await note(id, { status: 'failed', error: e.message });
  }
}

chrome.downloads.onChanged.addListener(async ({ id, state }) => {
  if (state?.current !== 'complete') return;
  if ((await local.get('on')).on) upload(id);
});

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return;
  if (m.done) note(m.done.id, m.done.error ? { status: 'failed', error: m.done.error } : { status: 'done', link: m.done.link });
  if (m.retry) upload(m.retry);
  if (m.connect) {
    signIn(true)
      .then(() => api('/drive/v3/about?fields=user(emailAddress)'))
      .then(about => local.set({ email: about.user.emailAddress, on: true }))
      .then(() => reply({ ok: true }), e => reply({ error: e.message }));
    return true;
  }
  if (m.disconnect) {
    session.get('auth').then(async ({ auth }) => {
      if (auth) await fetch(`https://oauth2.googleapis.com/revoke?token=${auth.token}`, { method: 'POST' }).catch(() => {});
      await session.remove('auth');
      await local.remove(['email', 'folderId']);
      await local.set({ on: false });
      reply({ ok: true });
    });
    return true;
  }
});

// Extension Dock (that id) opens this extension from its own list.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (sender.id !== 'dolmcnidikhndmpmffmcefnndmkhcgkj') return;
  if (m.dock === 'how') return void reply({ how: 'open' });
  const open = async () => {
    for (let i = 0; ; i++) { // the dock's own popup needs a moment to close
      try { return await chrome.action.openPopup({ windowId: m.windowId }); } catch (e) { if (i > 30) throw e; }
      await chrome.windows.update(m.windowId, { focused: true });
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  open().then(() => reply({}), (e) => reply({ error: e.message }));
  return true;
});
