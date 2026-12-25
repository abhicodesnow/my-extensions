// Reports copies to background.js, and types a chosen snippet into the box you were in.
const SECRET_FIELD = /passw|passcode|passphrase|\botp\b|one.?time|cvv|cvc|csc|security.?code|card.?num|cc-/i;

function send(message) {
  const up = location.ancestorOrigins;
  // chrome.runtime.id is gone once the extension is reloaded; the page then needs a refresh.
  if (chrome.runtime?.id) chrome.runtime.sendMessage({ ...message, top: up.length ? up[up.length - 1] : origin }).catch(() => {});
}

let copy = null;
function start(e) {
  if (!e.isTrusted) return;
  const el = e.composedPath()[0];
  const secret = el instanceof HTMLInputElement
    && (el.type === 'password' || SECRET_FIELD.test([el.autocomplete, el.name, el.id, el.placeholder, el.ariaLabel].join(' ')));
  const mine = copy = secret ? { skip: true } : { copied: getSelection().toString() };
  setTimeout(() => { if (mine.skip || mine.copied) send(mine); });
}
function finish(e) { // the page may have replaced what gets copied
  if (e.isTrusted && e.defaultPrevented && copy && !copy.skip) copy.copied = e.clipboardData.getData('text/plain');
}
for (const type of ['copy', 'cut']) {
  addEventListener(type, start, true);
  addEventListener(type, finish);
}
addEventListener('smart-clipboard-copy', (e) => {
  if (navigator.userActivation.isActive && typeof e.detail === 'string') send({ copied: e.detail });
});

// The frame holding the cursor passes its one-time code on, so the popup learns which frame it is.
addEventListener('message', (e) => {
  if (!e.data?.smartClipboardAsk || e.source !== parent || !chrome.runtime?.id) return;
  e.stopImmediatePropagation();
  chrome.runtime.sendMessage({ here: e.data.smartClipboardAsk }).catch(() => {});
}, true);

function focused() {
  let el = document.activeElement;
  for (let root; el instanceof HTMLElement && (root = chrome.dom.openOrClosedShadowRoot(el))?.activeElement;) el = root.activeElement;
  return el;
}
const editable = (el) => !!el && (el.isContentEditable || document.designMode === 'on'
  || (el.matches('textarea, input:is([type=text], [type=search], [type=url], [type=tel], [type=email], [type=number], [type=password], :not([type]))') && !el.disabled && !el.readOnly));

chrome.runtime.onMessage.addListener((m, sender, reply) => {
  const el = focused();
  if (m.host) reply(location.hostname);
  else if (m.ask) {
    const frame = el instanceof HTMLElement && el.matches('iframe, frame');
    if (frame) el.contentWindow.postMessage({ smartClipboardAsk: m.ask }, '*'); // only that frame gets the code
    reply({ frame, editable: editable(el) });
  } else if (m.insert && editable(el)) {
    const now = () => el.value ?? el.textContent;
    const before = now();
    document.execCommand('insertText', false, m.insert); // keeps Ctrl+Z working
    setTimeout(() => reply(now() !== before), 50);
    return true;
  } else if (m.insert) reply(false);
});
