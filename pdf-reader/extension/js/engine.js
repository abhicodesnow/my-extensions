// The worker around engine-core.js: one message in, one answer out, in order. It listens at once and loads MuPDF behind that:
// a message that arrives while a module is still loading would be lost.
let font = null;
const loading = Promise.all([import('../mupdf/mupdf.js'), import('./engine-core.js'), fetch('../fonts/DejaVuSans.ttf').then((r) => r.arrayBuffer()).then((b) => { font = new Uint8Array(b); }).catch(() => {})]).then(([mupdf, { createEngine }]) => createEngine(mupdf, { unicodeFont: () => font }));
let queue = loading.catch(() => {});
onmessage = ({ data: { id, name, args } }) => { queue = queue.then(async () => {
  try { const engine = await loading, result = engine[name](args ?? {}), buffers = [result, result?.bytes].filter((b) => b instanceof Uint8Array).map((b) => b.buffer); postMessage({ id, result }, buffers); } catch (e) { postMessage({ id, error: e.message || String(e) }); }
}); };
