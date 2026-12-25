// Bits shared by the popup and the settings page.
import { STEMS, FOLDERS } from './presets.js';

export function el(tag, props = {}, ...kids) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
}

// One slider per sound. Changes are saved at once, and the background plays them straight away.
export function mixer(s, id) {
  const box = el('div', { className: 'mixer' });
  for (const [stem, label] of Object.entries(STEMS)) {
    const input = el('input', { type: 'range', min: 0, max: 100, value: s.presets[id].mix[stem] || 0 });
    input.setAttribute('aria-label', label);
    input.oninput = () => {
      const mix = s.presets[id].mix;
      if (+input.value) mix[stem] = +input.value; else delete mix[stem];
      chrome.storage.local.set({ presets: s.presets });
    };
    box.append(el('label', {}, el('span', { textContent: label }), input));
  }
  return box;
}

// The folders this soundscape plays from that are still empty.
export async function emptyFolders(preset) {
  const files = await fetch('files.json').then((r) => r.json()).catch(() => ({}));
  return Object.keys(preset.mix).map((stem) => (stem === 'music' ? `music/${preset.playlist}` : FOLDERS[stem])).filter((f) => f && !files[f]?.length);
}
