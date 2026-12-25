// Shared by background.js and popup.js.
const local = chrome.storage.local;     // on disk: pins, settings
const session = chrome.storage.session; // in memory only: history, the unlocked key

// Password manager websites are never recorded unless you allow them in the popup.
const BLOCKED = ['bitwarden.com', 'bitwarden.eu', '1password.com', '1password.eu', 'lastpass.com', 'dashlane.com',
  'keepersecurity.com', 'nordpass.com', 'roboform.com', 'pass.proton.me', 'passwords.google.com'];
const inList = (list, host) => list.some(d => host === d || host.endsWith('.' + d));

// One change at a time, so a copy arriving while the popup edits the list can't undo the edit.
const update = (area, key, change) => navigator.locks.request('smart-clipboard', async () => {
  await area.set({ [key]: change((await area.get(key))[key] ?? []) });
});
