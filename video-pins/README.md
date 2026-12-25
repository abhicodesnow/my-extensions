# Video Pins

Press **P** while watching any web video to drop a glowing pin on its progress bar. Click the pin to jump back to that moment.

| Do | What happens |
|---|---|
| **P** | Pins the current moment ("📍 Pinned 12:34") |
| Click a pin | Jumps there |
| Hover a pin | Shows its time |
| Right-click a pin | Removes it |

- **On the site's own bar.** It finds the player's progress bar (YouTube, Vimeo, Netflix and others) and puts the pins on it. They show and hide along with the site's controls. Videos with the browser's plain controls get a slim track of their own along the bottom.
- **Fullscreen works**, both when a site fullscreens its player and when the video itself is fullscreen.
- **Saved per video.** Pins are still there next time. A link with a start time (`&t=90`) counts as the same video, and sites that switch videos without reloading (like YouTube) keep separate pins for each.
- P is ignored while you're typing in a box, and Ctrl/Alt/Shift+P are left alone. On a page with a video, P belongs to the extension, so a site's own P shortcut won't work there.

## Install (Brave or Chrome)
Open `brave://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder. Already open tabs need a reload.

## Test
    cd test && npm i && npm test        # CHROME=/snap/bin/brave for Brave; needs ffmpeg

## Notes
- For a video embedded in another page (an iframe), click on the video once so the key reaches it.
- Live streams can't be pinned, since they have no fixed timeline.
- Pins are stored in the browser (extension storage) and never leave your computer.
