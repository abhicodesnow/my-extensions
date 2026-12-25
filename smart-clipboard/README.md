# Smart Clipboard

A Brave/Chrome extension: your last 50 copies and your own pinned snippets, opened with **Alt+V**.

Install: `brave://extensions` → Developer mode → **Load unpacked** → pick `extension/`.

Text you read with the Snip Text extension is saved here too, under the same rules. Snip Text is recognised by its
ID, which the `key` in its manifest keeps the same on every computer.

## Privacy

- Copies are kept in memory only, and are gone when the browser closes.
- Normal snippets are saved on this computer as readable text. Private ones are encrypted (AES-256-GCM, key from
  your passphrase with PBKDF2, 600,000 rounds) and lock again 5 minutes after last use. Names stay readable.
- The extension's own pages are blocked from all network access (see `content_security_policy` in the manifest).
- Not saved: password and card fields, card numbers, access keys, password-like text, password manager sites,
  private windows. These are good guesses, not a guarantee.
- Not covered: text you insert or copy belongs to the website or the system clipboard from then on, and the
  browser's own "restore tabs" file can remember what is in a page's text boxes.
- Make bank details private from the start. Switching a snippet to private later can leave old traces on disk.

Removing the extension deletes your snippets, and there is no backup.

## Test

`cd test && npm i && npm test` runs it in real Chrome.
