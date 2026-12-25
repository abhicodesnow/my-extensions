# Ambient Tabs

Background sound that follows the website you're on. Rain and brown noise for GitHub, a fireplace and piano for Wikipedia, a coffee shop for Gmail, silence on YouTube, wind and waves on a new tab. Switching tabs crossfades over 2 seconds.

## Install (Brave or Chrome)
1. Open `brave://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder.
2. Pin it. The icon opens the popup: volume, mute, the soundscape for this site, and a slider for every sound.

## What it does
- **Soundscape per site.** 10 built-in ones (coding, reading, writing, creative, admin, shopping, doomscrolling, video, new tab, everything else), each a mix of up to 11 sounds.
- **Your own mixes.** Move the sliders in the popup and the change is heard at once and saved. *All settings* lets you add your own soundscapes and pick a music folder for each.
- **Rules.** In *All settings*, one per line, for example `github.com/*/issues  reading`, `localhost:3000  writing`, or `/regex/  idle`. The first match wins. *This site plays* in the popup adds one for the current site.
- **Ducking.** When any tab plays sound (a video, a call), the ambience fades out. It fades back 3 seconds after the sound stops.
- **Doomscrolling.** X, Instagram, Reddit and YouTube Shorts get a quiet clock tick. After 10 minutes it slowly gets louder, reaching 3x by minute 20. A 5-minute break resets it.
- **After 9 PM.** The coffee shop becomes rain, the wind chimes become fire, and `music/night` plays if it has files. You can turn this off in settings.

## Sounds
Rain, thunder, brown noise, wind, ocean waves, fire, wind chimes and the clock tick are generated in code, so nothing needs downloading.

Coffee shop, library and **all music** come from your own files (none are included):

| Folder (inside `extension/`) | Used by |
|---|---|
| `music/coding`, `music/reading`, `music/writing`, `music/creative`, `music/idle` | those soundscapes |
| `music/admin` | Email & admin, and Shopping |
| `music/night` | everything after 9 PM (optional) |
| `sounds/cafe`, `sounds/library` | Email & admin, Deep reading. Long recordings work best (30+ minutes). |

Each folder has a `TRACKS.txt` with the suggested tracks. Drop mp3, m4a, ogg, opus, wav or flac files in, then run:

    ./update-files.sh

No reload is needed. The popup tells you when a soundscape's folder is still empty.

## Test
    cd test && npm i && npm test        # CHROME=/snap/bin/brave for Brave

The test plays sound into a null device, so nothing comes out of your speakers.

## Notes
- **Privacy.** The extension reads tab addresses (that's the `tabs` permission) only to pick a soundscape. Nothing leaves your computer.
- The browser shuts down the audio page after 30 seconds of silence, for example during a long video. When sound comes back, the music starts from a different spot.
- Not built: the optional typing and scrolling micro-sounds from the concept. They would need a script running in every page you open.
