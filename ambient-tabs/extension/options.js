import { settings, PLAYLISTS, DEFAULTS } from './presets.js';
import { el, mixer } from './ui.js';

const $ = (id) => document.getElementById(id);
const s = await settings();
const save = (part) => chrome.storage.local.set(part);

$('night').checked = s.night;
$('night').onchange = () => save({ night: $('night').checked });

function presets() {
  $('presets').replaceChildren(...Object.entries(s.presets).map(([id, p]) => {
    const name = el('input', { value: p.name, ariaLabel: 'Name' });
    name.onchange = () => { p.name = name.value.trim() || id; save({ presets: s.presets }); };
    const list = el('select', { ariaLabel: 'Music folder' }, ...PLAYLISTS.map((f) => el('option', { value: f, textContent: `music/${f}`, selected: f === p.playlist })));
    list.onchange = () => { p.playlist = list.value; save({ presets: s.presets }); };
    const top = el('div', { className: 'top' }, name, list);
    if (!DEFAULTS.presets[id]) {
      top.append(el('button', { textContent: 'Delete', onclick: () => { delete s.presets[id]; save({ presets: s.presets }); presets(); } }));
    }
    return el('div', { className: 'card' }, top, el('small', { textContent: `Rule name: ${id}` }), mixer(s, id));
  }));
  $('ids').textContent = Object.keys(s.presets).join(', ');
}
presets();
$('add').onclick = () => {
  const id = `custom${Date.now().toString(36)}`;
  s.presets[id] = { name: 'My soundscape', playlist: 'idle', mix: { rain: 40 } };
  save({ presets: s.presets }); presets();
};

$('rules').value = s.rules.map(([pattern, id]) => `${pattern}  ${id}`).join('\n');
$('save').onclick = () => {
  const rules = [], bad = [];
  $('rules').value.split('\n').forEach((line, i) => {
    if (!line.trim()) return;
    const m = line.trim().match(/^(.*\S)\s+(\S+)$/);
    if (!m || !s.presets[m[2]]) return bad.push(i + 1);
    if (/^\/.+\/$/.test(m[1])) { try { new RegExp(m[1].slice(1, -1)); } catch { return bad.push(i + 1); } }
    rules.push([m[1], m[2]]);
  });
  $('error').textContent = bad.length ? `Fix line ${bad.join(', ')}: it needs a site and one of the soundscape names.` : 'Saved.';
  if (!bad.length) save({ rules });
};

const files = await fetch('files.json').then((r) => r.json()).catch(() => ({}));
$('files').replaceChildren(...Object.entries(files).map(([folder, names]) => el('tr', {}, el('td', {}, el('code', { textContent: `extension/${folder}` })), el('td', { textContent: names.length ? `${names.length} file(s)` : 'empty — see TRACKS.txt inside', className: names.length ? '' : 'dim' }))));
