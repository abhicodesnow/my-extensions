// Finds the text columns of a page from where its words are.
import { words } from './text.js';
const found = new Map();
export function reset() { found.clear(); }

export function columnsOf(pdf, n) {
  if (!found.has(n)) found.set(n, words(pdf, n).then(find));
  return found.get(n);
}
function find(items) {
  items = items.filter((i) => i.level && i.str.trim() && i.w > 0);
  if (items.length < 12) return [];
  // How many rows of text pass over each point across the page. Between columns, almost none do.
  const x0 = Math.min(...items.map((i) => i.x)), x1 = Math.max(...items.map((i) => i.x + i.w)), STEP = 2, over = new Float64Array(Math.ceil((x1 - x0) / STEP) + 1);
  for (const i of items) for (let k = Math.floor((i.x - x0) / STEP); k * STEP + x0 < i.x + i.w; k++) over[k] += i.h;
  const limit = [...over].sort((a, b) => a - b)[Math.floor(over.length * 0.7)] * 0.3;
  let bands = [], start = -1;
  over.forEach((v, k) => { if (v > limit && start < 0) start = k; if ((v <= limit || k === over.length - 1) && start >= 0) { bands.push([x0 + start * STEP, x0 + k * STEP]); start = -1; } });
  bands = bands.filter(([a, b]) => b - a > (x1 - x0) * 0.17); // bullets, line numbers and the like aren't columns
  if (!bands.length) return [];
  return bands.map(([a, b]) => {
    const inside = items.filter((i) => i.x >= a - 8 && i.x + i.w <= b + 8);
    const rows = inside.filter((i) => i.w > (b - a) * 0.3); // full lines set the top and bottom, not a stray page number
    const list = rows.length > 3 ? rows : inside;
    return { x0: Math.min(a, ...list.map((i) => i.x)), x1: Math.max(b, ...list.map((i) => i.x + i.w)), top: Math.max(...list.map((i) => i.y + i.h)), bottom: Math.min(...list.map((i) => i.y)) };
  }).filter((c) => Number.isFinite(c.top));
}
