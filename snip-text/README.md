# Snip Text

A Brave/Chrome extension. Press **Alt+S**, drag a box over a video, image or scan on a web page, and the text
inside it is copied.

Install: `brave://extensions` → Developer mode → **Load unpacked** → pick `extension/`.

- The text is read on this computer with Tesseract, which is included in `extension/ocr/`. The reader can't reach
  the internet (`content_security_policy` in the manifest), and pictures are never saved.
- It can only see a tab when you press the shortcut or its icon (`activeTab`).
- If Smart Clipboard is installed, the text is saved there too, unless you paused it, blocked the site, or it looks
  like a password or card number.
- English only. For another language, add its `.traineddata.gz` to `ocr/` and change `'eng'` in `reader.js`.
- Can't read: browser pages, the extension store, and protected video (Netflix and similar), which comes out black.

Included: tesseract.js and tesseract.js-core 7.0.0 (Apache 2.0, see `ocr/LICENSE`), English data (MIT).

Test: `cd test && npm i && npm test` runs it in real Chrome.
