# Phone Handoff

A Brave and Chrome extension. Click the icon or press **Alt+Q**, then scan the code to open this page on your phone.
Highlight some text or a link first and the code holds that instead. You can also right-click a link or highlighted text and
pick **Send to phone (QR code)**.

Install: `brave://extensions` → Developer mode → **Load unpacked** → pick `extension/`.

- The code is made on your computer. Nothing is sent anywhere, and it can only see a page when you use it there.
- It holds the page's full address, so anyone who scans it gets that address. Your phone may ask you to sign in.
- Up to about 1,000 letters (fewer in Hindi, which takes more room). Longer codes are hard to scan.
- Addresses that only work on this computer, like `localhost` or a file, get a message instead of a code.
- It never reads password boxes.

The code itself is made by `qrcode.js`: qrcode-generator 2.0.4 by Kazuhiko Arase (MIT), unchanged.

Test: `cd test && npm i && npm test`. It scans pictures of the real popup with a separate QR reader. For the snap version of
Brave, set `CHROME=/snap/bin/brave` and `TMPDIR` to a folder in `~/snap/brave/common`. `SCALE=1.25` tests a scaled screen.
