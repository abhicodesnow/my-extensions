// Picks the soundscape for the active tab and tells the offscreen page (which plays the audio) what to play.
import { settings, presetFor } from './presets.js';

const hasDoc = async () => (await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length > 0;
let creating;
async function ensureDoc() {
  if (await hasDoc()) return;
  creating ??= chrome.offscreen.createDocument({ url: 'offscreen.html', reasons: ['AUDIO_PLAYBACK'], justification: 'Plays the ambient soundscape for the active tab' }).finally(() => (creating = null));
  await creating;
}

async function state() {
  const s = await settings();
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const id = presetFor(tab?.url || tab?.pendingUrl, s.rules, s.presets), preset = s.presets[id];
  // Any tab playing sound (and not muted) ducks the ambience.
  const duck = (await chrome.tabs.query({ audible: true })).some((t) => !t.mutedInfo?.muted);
  // The clock tick gets louder the longer you stay; a 5-minute break resets it.
  let { doom } = await chrome.storage.session.get('doom');
  const now = Date.now();
  if (preset.mix.tick) {
    if (!doom || (doom.left && now - doom.left > 5 * 60e3)) doom = { since: now };
    delete doom.left;
  } else if (doom && !doom.left) doom.left = now;
  await chrome.storage.session.set({ doom });
  return { id, name: preset.name, mix: preset.mix, playlist: preset.playlist, since: preset.mix.tick ? doom.since : 0, duck, volume: s.volume, muted: s.muted, night: s.night, url: tab?.url };
}

async function update() {
  const s = await state();
  // The browser can live on for a while after its last window is closed.
  if (s.muted || !(await chrome.windows.getAll()).length) return (await hasDoc()) && chrome.offscreen.closeDocument();
  // Nothing to play and nothing playing: don't start the audio page.
  if (!Object.values(s.mix).some(Boolean) && !(await hasDoc())) return;
  await ensureDoc();
  chrome.runtime.sendMessage({ to: 'offscreen', state: s }).catch(() => {}); // if it isn't listening yet, it asks itself
}

let timer;
const soon = () => { clearTimeout(timer); timer = setTimeout(update, 150); };
chrome.tabs.onActivated.addListener(soon);
chrome.tabs.onUpdated.addListener((id, change, tab) => { if (change.url || 'audible' in change || change.mutedInfo || (tab.active && change.status)) soon(); });
chrome.tabs.onRemoved.addListener(soon);
chrome.windows.onRemoved.addListener(soon);
chrome.windows.onFocusChanged.addListener((id) => id !== chrome.windows.WINDOW_ID_NONE && soon());
chrome.storage.onChanged.addListener((c, area) => area === 'local' && soon());
chrome.runtime.onStartup.addListener(soon);
chrome.runtime.onInstalled.addListener(soon);
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.to !== 'background') return;
  state().then(reply);
  return true;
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
