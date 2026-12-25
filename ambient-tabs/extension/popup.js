import { settings } from './presets.js';
import { el, mixer, emptyFolders } from './ui.js';

const $ = (id) => document.getElementById(id);
const s = await settings();
let now = await chrome.runtime.sendMessage({ to: 'background' });

function draw() {
  const preset = s.presets[now.id];
  $('name').textContent = preset.name;
  let host = '';
  try { host = /^https?:|^file:/.test(now.url) ? new URL(now.url).hostname.replace(/^www\./, '') : ''; } catch {}
  $('site').textContent = host || 'browser page';
  $('pick').replaceChildren(...Object.entries(s.presets).map(([id, p]) => el('option', { value: id, textContent: p.name, selected: id === now.id })));
  $('pick').disabled = !host;
  $('pick').onchange = () => {
    // A rule for this site goes first, so it wins over the built-in ones.
    s.rules = [[host, $('pick').value], ...s.rules.filter(([pattern]) => pattern !== host)];
    now.id = $('pick').value;
    chrome.storage.local.set({ rules: s.rules });
    draw();
  };
  $('mixer').replaceChildren(mixer(s, now.id));
  emptyFolders(preset).then((empty) => {
    $('missing').replaceChildren(...(empty.length ? [`Nothing to play yet in ${empty.map((f) => `extension/${f}`).join(', ')}. Add audio files there, then run update-files.sh.`] : []));
  });
}
draw();

const mute = () => ($('mute').textContent = s.muted ? 'Unmute' : 'Mute');
mute();
$('mute').onclick = () => { s.muted = !s.muted; mute(); chrome.storage.local.set({ muted: s.muted }); };
$('volume').value = s.volume;
$('volume').oninput = () => chrome.storage.local.set({ volume: +$('volume').value });
$('settings').onclick = () => chrome.runtime.openOptionsPage();

const playing = async () => {
  const names = await chrome.runtime.sendMessage({ to: 'offscreen', now: true }).catch(() => []);
  $('now').textContent = names?.length ? `Playing: ${names.join(' · ')}` : '';
};
playing(); setInterval(playing, 3000);
