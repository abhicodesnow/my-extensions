importScripts('store.js');
const KEEP = 50;
const LONGEST = 50_000; // characters

// Scripts inside web pages can't read anything stored, even if a page breaks into one.
local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });

function luhn(digits) {
  const sum = [...digits].reverse().reduce((s, c, i) => s + (i % 2 ? (c * 2 > 9 ? c * 2 - 9 : c * 2) : +c), 0);
  return sum % 10 === 0;
}

// Why a copy should not be kept, or undefined.
function secret(text) {
  const t = text.trim();
  const digits = t.replace(/[ -]/g, '');
  if (/^\d{13,19}$/.test(digits) && luhn(digits)) return 'it looks like a card number';
  if (/\b\d{4}([ -])\d{4}\1\d{4}\1\d{1,7}\b/.test(t)) return 'it looks like a card number'; // even with a digit misread by OCR
  if (/-----BEGIN [A-Z ]*PRIVATE KEY/.test(t)) return 'it contains a private key';
  if (/\b(sk-[\w-]{16,}|sk_(live|test)_\w{16,}|gh[pousr]_\w{30,}|github_pat_\w{30,}|xox[a-z]-[\w-]{10,}|AKIA[A-Z0-9]{16}|AIza[\w-]{30,}|eyJ[\w-]{10,}\.eyJ[\w-]{10,}\.[\w-]+)/.test(t)) return 'it contains an access key';
  if (/^\S{8,64}$/.test(t) && /[a-z]/.test(t) && /[A-Z]/.test(t) && /\d/.test(t) && /[!@#$%^&*]/.test(t)
    && !/^[a-z][a-z\d+.-]*:\/\//i.test(t) && !/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(t)) return 'it looks like a password';
  if (t.length > LONGEST) return 'it is too long';
}

const hostOf = (origin) => { try { return new URL(origin).hostname; } catch { return ''; } };

// Returns what happened: 'saved', 'off' (paused or blocked site), or why it was skipped.
async function keep(m, origins) {
  const { paused, blocked = BLOCKED } = await local.get(['paused', 'blocked']);
  if (paused || origins.some(o => inList(blocked, hostOf(o)))) return 'off';
  const text = String(m.copied ?? '');
  const skipped = m.skip ? 'it came from a password or card field' : secret(text);
  if (skipped) {
    await session.set({ skipped });
    return skipped;
  }
  if (!text.trim()) return 'off';
  await update(session, 'history', list => [text, ...list.filter(t => t !== text)].slice(0, KEEP));
  await session.remove('skipped');
  return 'saved';
}

chrome.runtime.onMessage.addListener((m, sender) => {
  if (sender.id === chrome.runtime.id && sender.tab && ('copied' in m || 'skip' in m)) keep(m, [sender.origin, m.top]);
});
// Text read by Snip Text. The manifest lets only that extension and Extension Dock in.
chrome.runtime.onMessageExternal.addListener((m, sender, reply) => {
  if (typeof m?.copied !== 'string') return;
  keep({ copied: m.copied }, [m.top]).then(reply);
  return true;
});

// Tabs already open when this is installed or reloaded would otherwise need a refresh first.
chrome.runtime.onInstalled.addListener(async () => {
  for (const { id: tabId } of await chrome.tabs.query({})) {
    const target = { tabId, allFrames: true };
    chrome.scripting.executeScript({ target, files: ['hook.js'], world: 'MAIN', injectImmediately: true }).catch(() => {}); // browser pages refuse
    chrome.scripting.executeScript({ target, files: ['content.js'], injectImmediately: true }).catch(() => {});
  }
});

chrome.alarms.onAlarm.addListener(() => session.remove('key')); // locks private snippets again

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
