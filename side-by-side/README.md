# Side by Side

A Brave extension that puts 2, 3 or 4 open tabs side by side in one window. Four is the most.

Press **Alt+W**, type part of a tab's name, press Enter. Press Alt+W again to add a third and a fourth, swap sides, or separate them.

Install: `brave://extensions` → Developer mode → **Load unpacked** → pick `extension/`.

## How it works
- **2 tabs** are your real tabs, joined with the browser's own split view (`chrome.tabs.createSplit`). Nothing reloads. That
  function is in Brave 159 but not in Chrome 151.
- **3 or 4 tabs**: the browser refuses to join more than two, so the tab you're in stays real and the other half is a page of
  the extension (`grid.html`) showing copies of the others, stacked. The copies reload. The original tabs stay open, with their
  video and sound paused. Drag the dividers, or focus one and use the arrow keys.
- ✕ takes one out. When two are left, they are real tabs again. If you went to another page in a copy, that page gets its own tab.
  Text typed in a copy is lost when it closes.

## Limits of the copies
- Some pages don't work in one, such as Google's sign-in page. Sign in from a normal tab first.
- No camera, microphone or location in a copy. Keep a video call in the tab you're working in.
- Only ordinary web pages, not `brave://` pages or files on your disk.

## Privacy and safety
Its own pages are blocked from sending anything to the internet, and it keeps nothing except which side you chose and the list of
copies in that page's address. It needs access to all sites, to show copies of them and pause their originals.

Many sites refuse to be shown inside another page. For the copies only, it removes the two headers that say so
(`X-Frame-Options` and `Content-Security-Policy`). The second one also helps protect a site against injected scripts, so for
things like banking use a normal tab. A site inside a copy still can't frame a different site that refuses it.

## Test
`cd test && npm i && CHROME=/snap/bin/brave npm test`. With the snap version of Brave, also set `TMPDIR` to a folder in
`~/snap/brave/common`. `PART=two`, `copies` or `closing` runs one part.
