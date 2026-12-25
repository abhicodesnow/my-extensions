// Reading themes. The page is recoloured as a whole (viewer.css); photos, charts and diagrams are then laid back on top as they were.
export const THEMES = { light: 'Light', paper: 'Soft paper', sepia: 'Warm sepia', dark: 'Dark', oled: 'Midnight' };
export const isDark = (t) => t === 'dark' || t === 'oled';

// Scans and black-on-white line art should follow the theme like text does. Anything with colour, or that isn't mostly
// pale paper, is a picture and is left alone.
const sample = new OffscreenCanvas(64, 64).getContext('2d', { willReadFrequently: true });
function isPicture(canvas, [x, y, w, h], dark) {
  sample.drawImage(canvas, x, y, w, h, 0, 0, 64, 64);
  const d = sample.getImageData(0, 0, 64, 64).data;
  let pale = 0, colour = 0;
  for (let i = 0; i < d.length; i += 4) {
    const max = Math.max(d[i], d[i + 1], d[i + 2]), min = Math.min(d[i], d[i + 1], d[i + 2]);
    if (max - min > 45) colour++; else if (min > 205) pale++;
  }
  return pale < 4096 * 0.55 || (dark && colour > 4096 * 0.012); // on sepia and paper, pale charts look right tinted
}

// Puts untouched copies of a page's pictures over it. `coords` come from PDF.js: three corners for each picture, as shares of the page.
export function protect(canvas, holder, coords, theme, detail) {
  holder.querySelector(':scope > .keep')?.remove();
  if (theme === 'light' || !coords?.length || !canvas?.width) return 0;
  const keep = document.createElement('div'); keep.className = 'keep';
  for (let i = 0; i < coords.length; i += 6) {
    const x0 = Math.max(0, Math.min(coords[i], coords[i + 2], coords[i + 4])), x1 = Math.min(1, Math.max(coords[i], coords[i + 2], coords[i + 4]));
    const y0 = Math.max(0, Math.min(coords[i + 1], coords[i + 3], coords[i + 5])), y1 = Math.min(1, Math.max(coords[i + 1], coords[i + 3], coords[i + 5]));
    const w = canvas.width, h = canvas.height, box = [x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h];
    if (box[2] < 14 || box[3] < 14 || !isPicture(canvas, box, isDark(theme))) continue;
    // Zoomed far in, PDF.js draws a second, sharper canvas for the visible part; use that where it exists.
    const sharp = detail ? Math.min(4, detail.scale) : 1, copy = document.createElement('canvas');
    copy.width = Math.round(box[2] * sharp); copy.height = Math.round(box[3] * sharp);
    if (copy.width * copy.height > 4e7) continue;
    const ctx = copy.getContext('2d');
    ctx.drawImage(canvas, ...box, 0, 0, copy.width, copy.height);
    if (detail) ctx.drawImage(detail.canvas, (detail.x * w - box[0]) * sharp, (detail.y * h - box[1]) * sharp, detail.w * w * sharp, detail.h * h * sharp);
    Object.assign(copy.style, { left: `${x0 * 100}%`, top: `${y0 * 100}%`, width: `${(x1 - x0) * 100}%`, height: `${(y1 - y0) * 100}%` });
    keep.append(copy);
  }
  if (keep.childElementCount) holder.querySelector(':scope > .canvasWrapper, :scope > canvas').after(keep);
  return keep.childElementCount;
}

export function protectPage(view, theme) {
  let detail = null;
  const base = view.canvas, sharp = view.detailView?.canvas;
  if (base && sharp?.isConnected) {
    const p = view.div.getBoundingClientRect(), r = sharp.getBoundingClientRect();
    detail = { canvas: sharp, x: (r.left - p.left) / p.width, y: (r.top - p.top) / p.height, w: r.width / p.width, h: r.height / p.height };
    detail.scale = sharp.width / (detail.w * base.width);
  }
  return protect(base, view.div, view.imageCoordinates ?? view.pdfPage?.imageCoordinates, theme, detail);
}
