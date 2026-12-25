const $ = (id) => document.getElementById(id);
const MOST = 1000; // bytes; with more, the squares get too small for a phone to read easily
qrcode.stringToBytes = (text) => [...new TextEncoder().encode(text)]; // the library's own version breaks on Hindi and emoji

// Runs in the page.
function highlighted() {
  const box = document.activeElement;
  if (box?.type === 'password') return {};
  const selection = getSelection();
  const inBox = box && typeof box.selectionStart === 'number' ? box.value.slice(box.selectionStart, box.selectionEnd) : '';
  const text = (inBox || selection.toString()).trim();
  if (!text) return {};
  const plain = (s) => s.replace(/\s+/g, '');
  const links = inBox ? [] : [...document.links].filter(a => selection.containsNode(a, true));
  const link = links.length === 1 && plain(links[0].textContent).includes(plain(text)) ? links[0].href : undefined;
  return { text, link };
}

function problem(text) {
  if (!text) return 'This is one of the browser\'s own pages, so a phone can\'t open it.';
  let url;
  try { url = new URL(text); } catch { return; } // ordinary text
  if (/^(file|about|chrome|brave|chrome-extension|devtools|blob|data|javascript):$/.test(url.protocol)
    || /^https?:$/.test(url.protocol) && /^(localhost|.+\.localhost|127\..+|\[::1\]|0\.0\.0\.0)$/.test(url.hostname)) return 'Your phone can\'t open this address. It only works on this computer.';
}

function draw(text) {
  const size = new TextEncoder().encode(text).length;
  const trouble = problem(text) ?? (size > MOST ? `This is too long to scan easily. Highlight about ${Math.ceil((1 - MOST / size) * 100)}% less.` : '');
  $('status').textContent = trouble;
  $('content').textContent = text;
  $('code').hidden = Boolean(trouble);
  if (trouble) return;
  const code = qrcode(0, size > 300 ? 'L' : 'M'); // smallest size that fits; long text gets bigger squares instead of more error repair
  code.addData(text);
  code.make();
  const squares = code.getModuleCount();
  const across = squares + 8; // phones need an empty edge of 4 squares
  const px = Math.round(Math.max(4, Math.floor(320 / across)) * devicePixelRatio); // whole screen pixels, so the edges are sharp
  const canvas = $('code');
  canvas.width = canvas.height = across * px;
  canvas.style.width = canvas.style.height = `${across * px / devicePixelRatio}px`;
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff'; // also in dark mode: many phones can't read light on dark
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.fillStyle = '#000';
  for (let y = 0; y < squares; y++) for (let x = 0; x < squares; x++) if (code.isDark(y, x)) pen.fillRect((x + 4) * px, (y + 4) * px, px, px);
}

(async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const { clicked } = await chrome.storage.session.get('clicked');
  await chrome.storage.session.remove('clicked');
  let found = clicked && Date.now() - clicked.at < 5000 ? clicked : undefined; // from the right-click menu
  if (!found) {
    const frames = await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, func: highlighted }).catch(() => []); // not allowed on browser pages
    found = frames.map(f => f.result).find(r => r?.text) ?? {};
  }
  const text = found.text?.replace(/^www\.(?=\S+$)/i, 'https://www.'); // phones only open full addresses
  const options = { page: tab.url ?? '', // Brave hides the address of its own pages
    link: /^(https?|mailto|tel):/.test(found.link) ? found.link : undefined, text };
  for (const radio of document.querySelectorAll('[name=what]')) {
    radio.parentElement.hidden = !options[radio.value];
    radio.onchange = () => draw(options[radio.value]);
  }
  $('choices').hidden = !options.link && !options.text;
  const first = options.link ? 'link' : options.text ? 'text' : 'page';
  document.querySelector(`[value=${first}]`).checked = true;
  draw(options[first]);
})();
