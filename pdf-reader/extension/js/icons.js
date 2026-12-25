// Line icons, 24 x 24.
const PATHS = {
  back: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', minus: 'M6 12h12', plus: 'M6 12h12M12 6v12', crop: 'M6 2v16h16M2 6h16v16',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z', split: 'M4 5h16v14H4zM12 5v14', pin: 'M12 17v5M8 3h8l-1 7 3 3v2H6v-2l3-3z', note: 'M5 4h14v11l-5 5H5zM14 20v-5h5', scan: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 9h8v6H8z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5', more: 'M5 12h.01M12 12h.01M19 12h.01', x: 'M6 6l12 12M18 6 6 18', up: 'M6 15l6-6 6 6', down: 'M6 9l6 6 6-6', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13', goto: 'M7 17 17 7M9 7h8v8',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4', cursor: 'M6 3l12 9-5.5 1L10 19z', marker: 'M9 14l7-9 4 3-7 9H9zM5 20h14', under: 'M7 4v7a5 5 0 0 0 10 0V4M5 20h14', strike: 'M5 12h14M16 7c-1-2-7-3-8 0s8 4 8 8-7 4-9 1', squiggle: 'M4 18q2-3 4 0t4 0 4 0 4 0M7 13 12 4l5 9M9 10h6', pen: 'M4 20c4 0 3-5 6-8s6-7 8-5-2 5-5 8-6 2-9 5z', rect: 'M4 6h16v12H4z', ellipse: 'M12 6c5 0 8 2.7 8 6s-3 6-8 6-8-2.7-8-6 3-6 8-6z', line: 'M5 19 19 5', arrow: 'M5 19 19 5M10 5h9v9', callout: 'M4 5h16v10h-9l-5 5v-5H4z',
  form: 'M4 19h16M6 15V8M4 8h4M11 15l2-7 2 7', check: 'M5 13l4.5 4.5L19 7', date: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', sign: 'M3 17c3-1 5-9 7-9s-2 9 0 9 2-4 4-4 0 4 2 4 2-1 4-1M4 21h16', textedit: 'M4 6V4h10v2M9 4v12M7 16h4M14 20h2l5-5-2-2-5 5z', text: 'M5 7V4h14v3M12 4v16M9 20h6', image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15 9h.01', redact: 'M4 9h16v6H4zM7 9v6M10 9v6M13 9v6M16 9v6', stamp: 'M5 20h14M6 16h12v-2c0-1-3-1-4-2s1-3 1-5a3 3 0 0 0-6 0c0 2 2 4 1 5s-4 1-4 2z',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', number: 'M9 4 7 20M17 4l-2 16M5 9h15M4 15h15', cut: 'M8 8l12 10M8 16 20 6M6 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6z', ruler: 'M3 16 16 3l5 5L8 21zM7 12l2 2M10 9l2 2M13 6l2 2', poly: 'M4 18l4-11 6 5 6-7', area: 'M5 8l7-4 7 5-2 10H7z', scale: 'M4 12h16M4 8v8M20 8v8M12 10v4', shrink: 'M10 4v6H4M14 20v-6h6M10 10 4 4M14 14l6 6', lock: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3', unlock: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 5.6-1.5', compare: 'M4 5h7v14H4zM13 5h7v14h-7zM6 9h3M15 9h3M15 13h3', export: 'M12 15V4M8 8l4-4 4 4M5 14v6h14v-6',
  print: 'M7 9V4h10v5M7 17H4V9h16v8h-3M7 14h10v6H7z', folder: 'M3 6h6l2 2h10v11H3z', keyboard: 'M3 7h18v10H3zM7 10.5h.01M11 10.5h.01M15 10.5h.01M8 14h8', book: 'M12 7c-2-1.7-5-2-8-2v13c3 0 6 .3 8 2 2-1.7 5-2 8-2V5c-3 0-6 .3-8 2zM12 7v13', drive: 'M9 4h6l6 10-3 5H6l-3-5zM9 4l6 10M3 14h18M15 4 6 19', file: 'M6 3h8l4 4v14H6zM14 3v4h4', chevron: 'M9 6l6 6-6 6',
  undo: 'M8 9H4V5M4 9c3-4 8-5 12-2s4 9 0 12-7 2-9 0', redo: 'M16 9h4V5M20 9c-3-4-8-5-12-2s-4 9 0 12 7 2 9 0', save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6', replace: 'M6 3h9l4 4v14H6zM9 14h7M13 11l3 3-3 3', left: 'M4 5h16v14H4zM9 5v14', right: 'M4 5h16v14H4zM15 5v14', rotl: 'M4 5v5h5M4.5 10A8 8 0 1 1 4 14', rotr: 'M20 5v5h-5M19.5 10A8 8 0 1 0 20 14', page: 'M6 3h8l4 4v14H6zM14 3v4h4', lined: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h6',
};
export function drawIcons(root = document) {
  for (const el of root.querySelectorAll('[data-icon]')) {
    if (el.querySelector(':scope > svg')) continue;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('class', 'icon'); svg.setAttribute('aria-hidden', 'true'); path.setAttribute('d', PATHS[el.dataset.icon]); if (el.dataset.icon === 'more') path.setAttribute('stroke-width', '3');
    svg.append(path); el.prepend(svg); if (el.title && !el.ariaLabel) el.ariaLabel = el.title.replace(/ \(.*\)$/, '');
  }
}
