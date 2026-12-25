# My Extensions

27 small browser extensions for Brave and Chrome. Each folder is a separate extension, so you can install only the ones you want. They are plain JavaScript: nothing to build, no accounts, no tracking.

## Install

1. Get the code: `git clone https://github.com/abhicodesnow/my-extensions.git`, or **Code → Download ZIP** and unpack it.
2. Open `brave://extensions` (or `chrome://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and pick the **`extension`** folder inside the one you want, for example `my-extensions/browser-city/extension`.
4. Refresh the tabs that were already open.

Keep the folder where it is: the browser loads the extension from there. To update, run `git pull` and press **↻** on the extension.

Each extension has its own README with its features, limits and privacy notes. If a shortcut does nothing, another extension already uses it; change it in `brave://extensions/shortcuts`.

## Extensions

### Coding and study

| Extension | What it does | Shortcut | Also needs |
|---|---|---|---|
| [LeetForces](leetforces) | Codeforces with LeetCode's layout: problem on the left, editor on the right, one click to run the samples or submit |  | Linux helper |
| [Contest Radar](contest-radar) | Upcoming Codeforces, LeetCode and CodeChef contests, with an alarm before each one |  | Linux helper |
| [Clean PDF Reader](pdf-reader) | Reads and edits PDFs on your computer: themes, pins, highlights, forms, signatures, redaction, OCR |  | Linux helper only for Replace |
| [Ask Anywhere](ask-anywhere) | A small AI chat over any page, with free AI models or the real AI websites | Ctrl+/ or Alt+A | Your own free API key |
| [Prompt Minimap](prompt-minimap) | A jump-list of every prompt in a ChatGPT, Claude or Gemini chat |  |  |
| [Spotmark](spotmark) | Bookmark an exact spot in a long page and jump back to it | Alt+B, Alt+J |  |
| [Snip Text](snip-text) | Drag a box over a video, image or scan and copy the text in it, offline | Alt+S |  |
| [Smart Clipboard](smart-clipboard) | Your last 50 copies and your own snippets | Alt+V |  |

### Focus and safety

| Extension | What it does | Shortcut | Also needs |
|---|---|---|---|
| [Lock-In Mode](lock-in) | A focus timer that blocks chosen sites and words and strips YouTube to search and your video |  |  |
| [Strict Blocker](strict-blocker) | Blocks chosen sites and words, with a strict switch for adult content |  |  |
| [WhatsApp Shield](whatsapp-shield) | Blurs WhatsApp Web until you point at it | Alt+H |  |

### Video

| Extension | What it does | Shortcut | Also needs |
|---|---|---|---|
| [Video Pins](video-pins) | Pin moments on any web video and jump back to them | P |  |
| [Video Gestures](video-gestures) | Drag on a video to scrub, or change volume and brightness |  |  |
| [Pop Out](pop-out) | Keep any part of a page live in a small floating window | Alt+P | GNOME helper to stay on top on Wayland |
| [Any Fullscreen](any-fullscreen) | Makes any page fullscreen | Alt+Shift+F |  |

### Tabs and downloads

| Extension | What it does | Shortcut | Also needs |
|---|---|---|---|
| [Side by Side](side-by-side) | 2, 3 or 4 tabs next to each other in one window | Alt+W | Brave |
| [Duplicate Tab Blocker](duplicate-tab-blocker) | Goes to the tab that's already open instead of opening the page twice |  |  |
| [Infinite Pages](infinite-scroll) | Joins the next page of results underneath as you scroll |  |  |
| [Download Bubble](download-bubble) | A card for each finished download: drag it or copy it straight into a chat or email |  |  |
| [Downloads to Drive](downloads-to-drive) | Uploads finished downloads to your Google Drive |  | Your own Google client ID |
| [Phone Handoff](phone-handoff) | A QR code to open this page, text or link on your phone | Alt+Q |  |

### Look, sound and fun

| Extension | What it does | Shortcut | Also needs |
|---|---|---|---|
| [Browser City](browser-city) | Every site you visit is a building that grows with the time you spend there | Alt+M |  |
| [Page Remix](page-remix) | Hide, move or resize any part of any website, for good | Alt+R |  |
| [Ambient Tabs](ambient-tabs) | Background sound that follows the site you are on |  | Your own music, optional |
| [Cherry Blossom](cherry-blossom) | Petals falling over every page |  |  |
| [Stardust Trail](stardust-trail) | A trail of stardust behind your mouse |  |  |

### One button for all of them

| Extension | What it does | Shortcut | Also needs |
|---|---|---|---|
| [Extension Dock](extension-dock) | Holds all your extensions in one toolbar button, sorted into groups | Alt+X |  |

Most were made and tested with Brave on Ubuntu. The "Linux helper" ones use a small script on your computer for the parts a browser can't do; their READMEs explain how to install and remove it.

## Change one

Fork this repo, edit the files in the extension's `extension/` folder, and press **↻** in `brave://extensions`. Most have tests that run in a real browser:

    cd browser-city/test
    npm install
    npm test                              # Google Chrome
    CHROME=/snap/bin/brave npm test       # Brave from the Snap Store

## License

[MIT](LICENSE), except [Clean PDF Reader](pdf-reader), which includes MuPDF and is under the [AGPL-3.0](pdf-reader/LICENSE). Code and fonts by others keep their own licences; see [THIRD_PARTY.md](THIRD_PARTY.md).

These extensions aren't connected with or endorsed by the websites they work on.
