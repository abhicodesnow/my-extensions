# Lock-In Mode

Pick a time, say what you're working on if you like, and press start.

- **A timer on every page.** It stays in a corner, in fullscreen too. Drag it to another corner; it can't be closed. Only **End early** in the extension's popup stops it.
- **Blocked sites and words.** A site (`instagram.com`, `reddit.com/r/memes`) blocks all its pages. A word (`cricket`, `web series`) blocks any page with it in the address or title, searches included. While the timer runs you can add to the list, but not remove from it. A blocked page is covered, not closed: anything typed in it is still there afterwards.
- **A congrats message** when time's up, with today's total. It closes in every tab at once, or by itself after 20 seconds. Ending early doesn't show it or count.

On YouTube, only what you came for is left:

| Hidden | Kept |
|---|---|
| Home, Shorts, Trending and Subscriptions (a countdown shows instead) | Search |
| Recommendations beside a video, on its end screen and in fullscreen | The video, its comments and description |
| Shorts and "People also watched" rows in search | Playlists, History, channel pages |
| Autoplay to a recommended video | Autoplay to the next video of a playlist |

## Install (Brave or Chrome)
Open `brave://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder.

## Test
    cd test && npm i && npm test        # CHROME=/snap/bin/brave for Brave

`timer.mjs` covers the timer, blocking and congrats on small local pages. `test.mjs` runs on the real YouTube, signed out, so it needs internet.

## Notes
- Browsers don't let extensions onto their own pages: the new tab page, settings, and the extension store. There's no timer or blocking there.
- In private windows it only works if you turn on **Allow in Private** in the extension's details.
- What's hidden on YouTube is listed in `extension/youtube.css` by YouTube's own element names. If YouTube is redesigned and something shows up again, that's the file to update.
- Nothing leaves your computer.
