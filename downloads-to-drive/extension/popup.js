const $ = (id) => document.getElementById(id);
const local = chrome.storage.local;

$('redirect').textContent = chrome.identity.getRedirectURL();
chrome.extension.isAllowedFileSchemeAccess().then(ok => { $('files').hidden = ok; });

async function render() {
  const { on, email, clientId = '', uploads = [] } = await local.get(['on', 'email', 'clientId', 'uploads']);
  $('on').checked = !!on;
  $('on').disabled = !email;
  $('setup').hidden = !!email;
  $('account').hidden = !email;
  $('email').textContent = email || '';
  if (document.activeElement !== $('clientId')) $('clientId').value = clientId;
  $('empty').hidden = uploads.length > 0;
  $('list').replaceChildren(...uploads.map(u => {
    const li = document.createElement('li');
    const name = document.createElement('span');
    name.className = 'name';
    name.textContent = name.title = u.name;
    const status = document.createElement('span');
    status.className = 'dim';
    if (u.status === 'done') {
      const a = Object.assign(document.createElement('a'), { href: u.link, target: '_blank', textContent: 'Saved to Drive ↗' });
      status.append(a);
    } else if (u.status === 'uploading') {
      status.textContent = 'Uploading…';
    } else {
      status.className = 'dim row failed';
      const retry = Object.assign(document.createElement('button'), { textContent: 'Retry' });
      retry.onclick = () => chrome.runtime.sendMessage({ retry: u.id });
      status.append(u.error || 'Failed', retry);
    }
    li.append(name, status);
    return li;
  }));
}

async function connect() {
  const clientId = $('clientId').value.trim();
  if (!clientId && $('account').hidden) { $('error').textContent = 'Paste your Client ID first.'; return; }
  if (clientId) await local.set({ clientId });
  $('error').textContent = 'Opening Google sign-in…';
  const r = await chrome.runtime.sendMessage({ connect: true });
  $('error').textContent = r?.error || '';
}

$('on').onchange = () => local.set({ on: $('on').checked });
$('clientId').onchange = () => local.set({ clientId: $('clientId').value.trim() });
$('connect').onclick = connect;
$('reconnect').onclick = connect;
$('disconnect').onclick = () => chrome.runtime.sendMessage({ disconnect: true });
chrome.storage.onChanged.addListener(render);
render();

// Opening the popup counts as seeing any failures, so the red "!" goes away.
local.set({ seen: Date.now() });
chrome.action.getBadgeText({}).then(t => { if (t === '!') chrome.action.setBadgeText({ text: '' }); });
