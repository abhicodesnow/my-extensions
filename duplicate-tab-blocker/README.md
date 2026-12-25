# Duplicate Tab Blocker

A Brave and Chrome extension. Open a page that's already open in another tab, and it goes to that tab and closes the new one.
Click the icon to turn it off or on.

Install: `brave://extensions` → Developer mode → **Load unpacked** → pick `extension/`.

- Only a **new** tab is ever closed, never one that already had a page in it.
- The address has to match exactly: `/page?id=1` and `/page?id=2` are different pages, and so are `/page` and `/page#part`.
- It decides when the page starts to arrive, so redirects are handled and sent forms aren't lost. On a slow site the new tab
  shows for a moment first. Links that pass through an in-between page that redirects with a script aren't caught.
- Left alone: "Duplicate" from the tab menu, reopened and restored tabs, popup windows, sent forms.
- It compares your tabs' addresses on your computer. Nothing is sent anywhere, and no addresses are saved.

Test: `cd test && npm i && npm test`. For the snap version of Brave, set `CHROME=/snap/bin/brave` and `TMPDIR` to a folder in
`~/snap/brave/common`.
