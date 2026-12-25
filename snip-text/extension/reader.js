// Reads text with Tesseract, using only the files in ocr/. Pictures stay in memory.
const ocr = (path) => chrome.runtime.getURL('ocr/' + path);
const engine = (async () => {
  const worker = await Tesseract.createWorker('eng', 1, {
    workerPath: ocr('worker.min.js'), corePath: ocr('tesseract-core-simd-lstm.wasm.js'), langPath: ocr(''),
    workerBlobURL: false, cacheMethod: 'none',
  });
  await worker.setParameters({ tessedit_pageseg_mode: '3', user_defined_dpi: '144' });
  return worker;
})();

// The engine holds a lot of memory, so it goes away when you haven't used it for 5 minutes.
let idle;
const stayAwake = () => { clearTimeout(idle); idle = setTimeout(() => window.close(), 5 * 60_000); };
stayAwake();

// The area, enlarged, with a margin in its own background colour: screen text is small for an OCR engine.
function enlarge(picture, { x, y, w, h }) {
  const times = w * h > 3e6 ? 1 : 2; // a whole 4K screen is big enough already
  const canvas = new OffscreenCanvas(w * times + 40, h * times + 40);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(picture, x, y, w, h, 20, 20, w * times, h * times);
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const counts = new Uint32Array(256), d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    const grey = Math.round(d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114);
    if (d[i + 3]) counts[grey]++;
    d[i] = grey;
  }
  let middle = 0, seen = 0;
  while ((seen += counts[middle]) < w * h * times ** 2 / 2) middle++;
  return { canvas, ctx, image, middle };
}
function draw({ canvas, ctx, image, middle }, shade) {
  const out = new ImageData(canvas.width, canvas.height);
  for (let i = 0; i < out.data.length; i += 4) {
    out.data[i] = out.data[i + 1] = out.data[i + 2] = shade(image.data[i + 3] ? image.data[i] : middle);
    out.data[i + 3] = 255;
  }
  ctx.putImageData(out, 0, 0);
  return canvas.convertToBlob();
}

async function recognize(blob) {
  const { data } = await (await engine).recognize(blob, {}, { text: true, blocks: true });
  const words = data.blocks.flatMap(b => b.paragraphs).flatMap(p => p.lines).flatMap(l => l.words);
  const letters = words.reduce((n, w) => n + w.text.length, 0);
  // Under 50 is mostly noise, so it doesn't count.
  return { text: data.text.trim(), sure: words.reduce((n, w) => n + Math.max(0, w.confidence - 50) * w.text.length, 0), clear: letters && data.confidence > 85 };
}

async function read(shot, crop) {
  const picture = await createImageBitmap(await (await fetch(shot)).blob());
  const area = enlarge(picture, crop);
  picture.close();
  const plain = await recognize(await draw(area, v => v));
  if (plain.clear) return plain.text;
  // Subtitles over a moving picture: try again with only the bright letters.
  const bright = await recognize(await draw(area, v => v > 205 ? 0 : 255));
  const best = bright.sure > plain.sure * 1.25 ? bright : plain;
  return best.sure ? best.text : '';
}

function copy(text) {
  const box = document.getElementById('clip');
  box.value = text;
  box.select();
  if (!document.execCommand('copy')) throw new Error('copy refused');
  box.value = '';
}

// Also hands the text to the Smart Clipboard extension, which applies its own privacy rules.
// Answers 'saved', 'off', or why it wasn't saved; undefined if Smart Clipboard isn't there.
const SMART_CLIPBOARD = 'lhjfgefmlaganegcnamhijlpaplbapgj';
const share = (text, sender) => sender.tab?.incognito ? undefined
  : chrome.runtime.sendMessage(SMART_CLIPBOARD, { copied: text, top: sender.origin }).catch(() => undefined);

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !m.shot) return;
  stayAwake();
  read(m.shot, m.crop)
    .then(async (text) => {
      if (text) copy(text);
      reply({ text, smart: text && await share(text, sender) });
    })
    .catch((e) => { console.error(e); reply({ error: 'Something went wrong while reading. Try again.' }); });
  return true;
});
