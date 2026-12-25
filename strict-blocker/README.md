# Strict Blocker

Blocks the sites and words you choose, and takes you to a website you pick instead. Click the icon to set it up.

- **Sites and words.** `instagram.com` or `reddit.com/r/memes` blocks all its pages. A word (`cricket`) blocks any page with it in the address or title, searches included. Removing one takes a ten-second wait.
- **Take me here instead.** Blocked pages open this website, before the blocked one has loaded. Left empty, you see a short message.
- **Block adult content.** One switch, much stricter than a word:
  - known adult sites, adult words in the address or title, and pages whose text is full of them
  - explicit searches on any site ("naked woman", but not "naked mole rat" or "breast cancer")
  - pictures whose description is explicit are hidden, and pages made up mostly of them are blocked
  - sites that label themselves adult for parental filters
  - Reddit: 18+ communities, profiles and posts are blocked, and 18+ posts in normal feeds are hidden
  - Google, Bing, DuckDuckGo, Brave Search and Yahoo are kept on strict SafeSearch
  - pictures and videos other sites load from known adult sites
  - turning it off takes three questions and a 30-second wait, and resets your day count

## Install (Brave or Chrome)
Open `brave://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder. In its **Details**, turn on **Allow in Private**, or private windows aren't covered.

## Test
    cd test && npm i && npm test        # CHROME=/snap/bin/brave for Brave

`test.mjs` uses local stand-in sites. `real.mjs` opens ordinary real pages (and needs internet) to check they are not blocked.

## Notes
- It reads words and descriptions, not the pictures themselves. An adult picture that nothing on the page describes gets through.
- The word lists and known sites are at the top of `extension/shared.js`.
- Extensions can always be switched off in the browser's settings.
- Nothing leaves your computer.
