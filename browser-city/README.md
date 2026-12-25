# Browser City

Every site you visit is a building. The more time you spend there, the taller it grows.

Load `extension/` in `brave://extensions` (Developer mode → Load unpacked). Then **Alt+M**, the icon, or Extension Dock opens the city.

- **Today, 7 days, 30 days, All** choose which days are shown. The line at the bottom says how much time one floor is; a small house is less than one floor. **Lit windows** = visited today.
- **Click a building** (or a site in the list) for the pages you opened there.
- Each kind of site has its own district. The sky follows your clock.
- **Demolish** deletes one site's time. The building comes back if you visit the site again.

**What is counted:** the tab in front, in the window you're using. It stops 2 minutes after you last used the mouse or keys, unless the tab is playing sound. Time in other apps, private windows, Brave's own pages and other extensions isn't counted.

**Before you installed it:** the first city is built from Brave's history (up to 90 days). History has no times, so each visit is counted until the next one, at most 10 minutes. Long videos are therefore too short there. From then on, time is measured.

**Privacy:** everything stays in this browser. The city saves only site names and seconds per day; page names are read from Brave's history when you click. Clearing Brave's history does not clear the city: use Demolish, or remove the extension.

**Tests:** in `test/`: `npm i && npm test` (`CHROME=/snap/bin/brave` for Brave).
