const $ = (s) => document.querySelector(s);
const checks = ['enabled', 'stardust', 'blooms', 'pointer'];
const sliders = { length: (v) => `${(v / 1000).toFixed(1)} s`, thickness: (v) => `${v} px`, opacity: (v) => `${v}%` };
const pointerColors = ['border', 'inside'];
const MOST_COLORS = 6;
const save = (change) => chrome.storage.local.set(change);
let colors = [];

function show(settings) {
  for (const key of checks) $(`#${key}`).checked = settings[key];
  for (const key of pointerColors) $(`#${key}`).value = settings[key];
  for (const key in sliders) {
    $(`#${key}`).value = settings[key];
    $(`output[for=${key}]`).textContent = sliders[key](settings[key]);
  }
  colors = [...settings.colors];
  showColors();
}

function showColors() {
  $('ul').replaceChildren(...colors.map((color, i) => {
    const item = document.createElement('li');
    const picker = Object.assign(document.createElement('input'), { type: 'color', value: color });
    picker.setAttribute('aria-label', `Trail color ${i + 1}`);
    picker.oninput = () => { colors[i] = picker.value; save({ colors }); };
    item.append(picker);
    if (colors.length > 1) {
      const remove = Object.assign(document.createElement('button'), { className: 'remove', textContent: '×', title: 'Remove' });
      remove.setAttribute('aria-label', `Remove trail color ${i + 1}`);
      remove.onclick = () => { colors.splice(i, 1); save({ colors }); showColors(); $('ul input').focus(); };
      item.append(remove);
    }
    return item;
  }));
  if (colors.length === MOST_COLORS) return;
  const add = Object.assign(document.createElement('button'), { id: 'add', textContent: '+', title: 'Add a color' });
  add.setAttribute('aria-label', 'Add a trail color');
  add.onclick = () => { colors.push('#a8e6cf'); save({ colors }); showColors(); [...document.querySelectorAll('ul input')].at(-1).focus(); };
  $('ul').append(add);
}

for (const key of checks) $(`#${key}`).onchange = (e) => save({ [key]: e.target.checked });
for (const key of pointerColors) $(`#${key}`).oninput = (e) => save({ [key]: e.target.value });
for (const key in sliders) {
  $(`#${key}`).oninput = (e) => {
    $(`output[for=${key}]`).textContent = sliders[key](e.target.value);
    save({ [key]: Number(e.target.value) });
  };
}
$('#reset').onclick = () => { save(trailDefaults); show(trailDefaults); };
chrome.storage.local.get(trailDefaults).then(show);
