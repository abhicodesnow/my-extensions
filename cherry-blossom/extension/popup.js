const $ = (s) => document.querySelector(s);
const unit = { fallSpeed: '×', maxSize: ' px', delay: ' ms' };
const MOST_COLORS = 6;
const save = (change) => chrome.storage.local.set(change);
let colors = [];

function show(settings) {
  $('#enabled').checked = settings.enabled;
  for (const key in unit) {
    $(`#${key}`).value = settings[key];
    $(`output[for=${key}]`).textContent = settings[key] + unit[key];
  }
  colors = [...settings.colors];
  showColors();
}

function showColors() {
  $('ul').replaceChildren(...colors.map((color, i) => {
    const item = document.createElement('li');
    const picker = Object.assign(document.createElement('input'), { type: 'color', value: color });
    picker.setAttribute('aria-label', `Petal color ${i + 1}`);
    picker.oninput = () => { colors[i] = picker.value; save({ colors }); };
    item.append(picker);
    if (colors.length > 1) {
      const remove = Object.assign(document.createElement('button'), { className: 'remove', textContent: '×', title: 'Remove' });
      remove.setAttribute('aria-label', `Remove petal color ${i + 1}`);
      remove.onclick = () => { colors.splice(i, 1); save({ colors }); showColors(); $('ul input').focus(); };
      item.append(remove);
    }
    return item;
  }));
  if (colors.length === MOST_COLORS) return;
  const add = Object.assign(document.createElement('button'), { id: 'add', textContent: '+', title: 'Add a color' });
  add.setAttribute('aria-label', 'Add a petal color');
  add.onclick = () => { colors.push('#ffffff'); save({ colors }); showColors(); [...document.querySelectorAll('ul input')].at(-1).focus(); };
  $('ul').append(add);
}

$('#enabled').onchange = (e) => save({ enabled: e.target.checked });
for (const key in unit) {
  $(`#${key}`).oninput = (e) => {
    $(`output[for=${key}]`).textContent = e.target.value + unit[key];
    save({ [key]: Number(e.target.value) });
  };
}
$('#reset').onclick = () => { save(blossomDefaults); show(blossomDefaults); };
chrome.storage.local.get(blossomDefaults).then(show);
