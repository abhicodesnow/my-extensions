# Any Fullscreen

A Brave and Chrome extension. **Alt+Shift+F** (or the icon) makes the window fullscreen on any site. **Esc** or Alt+Shift+F again
brings it back the way it was, maximized or not.

Install: `brave://extensions` → Developer mode → **Load unpacked** → pick `extension/`.

**To use Alt+F instead:** open `brave://extensions/shortcuts`, find Any Fullscreen, click the pencil next to
"Fullscreen on or off" and press Alt+F. A browser won't let an extension take its own keys by itself (Alt+F opens Brave's menu),
but it lets you assign them there. If the menu still opens instead, pick another key.

- Esc works in the tab where you went fullscreen. After switching tabs or going to another page, use Alt+Shift+F to come back.
  On the browser's own pages too.
- The site still gets its Esc as well (to close a menu, for example).
- It only sees a page when you press the key there, and only listens for Esc. Nothing is saved or sent.

Test: `cd test && npm i && npm test`. For the snap version of Brave, set `CHROME=/snap/bin/brave` and `TMPDIR` to a folder in
`~/snap/brave/common`.
