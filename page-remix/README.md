# Page Remix

Hide, move or resize any part of any website. It stays that way every time you visit.

Load `extension/` in `brave://extensions` (Developer mode → Load unpacked). Then **Alt+R**, the icon, or Extension Dock opens the editor on a page.

- **Click** a part, then **Hide** (Delete), **drag** it to move it (Shift+arrows for small steps), or drag a **dot** to resize it.
- **▲ ▼** (or ↑ ↓) choose the box around it or the part inside.
- **All N like this** changes every part of the same kind, like all promoted cards.
- **Whole site** on: every page of the site. Off: only pages like this one (parts of the address with numbers may differ).
- **Undo** (Ctrl+Z), **Changes** (put back one or all), **See original**, **Done** (Esc).

Everything stays in this browser. Lock-In Mode's timer can't be chosen.

**Limits:** a moved part leaves its old space empty. Parts without a lasting name are remembered by their place; the editor says so, and they may need redoing after a redesign. Moves are in pixels, so a much smaller window can look different. Frames from other sites (some adverts, embedded videos) can only be changed as a whole box. Some sites, like video players, set sizes themselves and may not follow.

**Tests:** in `test/`: `npm i && npm test` (`CHROME=/snap/bin/brave` for Brave).
