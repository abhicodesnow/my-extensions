# Pop Out

A Brave and Chrome extension. Pop any part of a page out into a small floating window that stays live: a score, a timer, a chat, a table.

Press **Alt+P** (or click the icon), then click something, or drag a box around any area. ↑ and ↓ choose something bigger or
smaller, Esc cancels. The button at the top of the floating window goes back to the tab.

Install: `brave://extensions` → Developer mode → **Load unpacked** → pick `extension/`.

## Keeping it on top (GNOME on Wayland)
There, the browser can't ask for its window to stay on top. Either:
- press **Alt+Space** in the floating window and choose **Always on Top**, each time, or
- run `gnome/install.sh` once, then log out and back in. It adds a small GNOME helper that does it for you, also for ordinary
  video picture-in-picture. Made for GNOME 50. Remove it with `gnome-extensions uninstall pop-out-on-top@local`.

## How it works
It shows a live, cropped picture of the tab (`chrome.tabCapture`) in a Document Picture-in-Picture window. The page itself isn't
changed, so nothing on it breaks. The picture is never saved or sent anywhere, and the site can't see it.

- It keeps going while you're in another tab. If you scroll the part out of view in its own tab, the last picture stays, marked as
  paused, until you scroll back.
- Clicks and scrolling in the window are passed to the page. Typing isn't, links don't open, and some sites ignore passed-on clicks.
- One floating window at a time: the browser's limit. It closes when its tab closes or goes to another page.
- Only on https sites (and localhost): the browser's rule.

Test: `cd test && npm i && npm test`. For the snap version of Brave, set `CHROME=/snap/bin/brave` and `TMPDIR` to a folder in
`~/snap/brave/common`. `SCALE=1.25` tests a scaled screen.
