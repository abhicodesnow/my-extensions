// The card for one finished download. Dragging it drags the real file (like the browser's own downloads list).
(async () => {
  const q = new URLSearchParams(location.search);
  const id = +q.get('id'), token = q.get('token'), tab = +q.get('tab'), popup = q.has('popup');
  const $ = (s) => document.querySelector(s);
  const [item] = (await chrome.storage.session.get(token))[token] === id ? await chrome.downloads.search({ id }) : [];
  if (!item?.exists) { $('.name').textContent = 'That download is gone'; $('.hint').textContent = 'It was moved or deleted.'; return; }

  // Tells the page's corner script things; in the toolbar popup there is no page, so act here.
  const tell = (m) => (popup ? null : chrome.tabs.sendMessage(tab, m, { frameId: 0 }).catch(() => {}));
  const close = () => (popup ? window.close() : tell({ close: true }));

  const name = item.filename.split('/').pop();
  $('.name').textContent = name;
  $('.name').title = item.filename;
  const image = /^image\//.test(item.mime) || /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i.test(name);
  const fileUrl = `file://${item.filename.split('/').map(encodeURIComponent).join('/')}`;
  const canRead = await chrome.extension.isAllowedFileSchemeAccess();
  const img = $('.thumb img');
  let picture = null; // the image file, when we can read it
  if (image && canRead) {
    try { picture = await (await fetch(fileUrl)).blob(); img.src = URL.createObjectURL(picture); } catch {}
  }
  if (!picture) {
    img.src = await chrome.downloads.getFileIcon(id, { size: 32 }).catch(() => '');
    img.classList.add('icon');
    if (image && !canRead) $('.tip').hidden = false;
  }
  $('.tip').onclick = () => chrome.tabs.create({ url: `chrome://extensions/?id=${chrome.runtime.id}` });
  tell({ ready: { token, image: !!picture, path: item.filename } });

  // Ctrl+C copies a PNG; any image the browser can show converts to one.
  async function png() {
    const bitmap = await createImageBitmap(picture).catch(async () => { const el = new Image(); el.src = img.src; await el.decode(); return el; });
    const canvas = new OffscreenCanvas(bitmap.width || bitmap.naturalWidth, bitmap.height || bitmap.naturalHeight);
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    return canvas.convertToBlob({ type: 'image/png' });
  }
  const toDataUrl = (blob) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
  chrome.runtime.onMessage.addListener((m, sender, reply) => {
    if (m.wantPng === token && picture) { png().then(toDataUrl).then(reply); return true; }
    if (m.copied === token) copied(!m.failed);
  });
  function copied(ok) {
    $('.hint').textContent = ok ? (picture ? '✓ Copied the picture' : '✓ Copied the file’s location') : 'Couldn’t copy here';
    $('.hint').classList.toggle('done', ok);
  }
  // Ctrl+C with the card itself focused (always the case in the toolbar popup).
  addEventListener('keydown', async (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'c') return;
    e.preventDefault();
    try {
      await navigator.clipboard.write([picture ? new ClipboardItem({ 'image/png': png() }) : new ClipboardItem({ 'text/plain': new Blob([item.filename], { type: 'text/plain' }) })]);
      copied(true);
    } catch { copied(false); }
  });

  const thumb = $('.thumb');
  thumb.addEventListener('dragstart', (e) => {
    e.preventDefault();
    chrome.downloads.drag(id); // the real file, so chats, mail and upload boxes get it as if dragged from the file manager
    tell({ hold: 15000 });
  });
  thumb.addEventListener('click', () => { chrome.downloads.open(id); close(); });
  $('button').onclick = close;

  document.documentElement.addEventListener('mouseenter', () => tell({ hold: true })); // see the page's script
  // In the toolbar popup: close after 5 seconds, not while you're pointing at it. (On a page, the page's script does this.)
  let popupTimer = popup ? setTimeout(close, 5000) : 0;
  if (popup) {
    document.documentElement.addEventListener('mouseenter', () => clearTimeout(popupTimer));
    document.documentElement.addEventListener('mouseleave', () => { popupTimer = setTimeout(close, 4000); });
  }
  globalThis.bubbleState = () => ({ name, picture: !!picture, icon: img.classList.contains('icon'), tip: !$('.tip').hidden, loaded: img.complete && img.naturalWidth > 0 }); // for the tests
})();
