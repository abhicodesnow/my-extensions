# Video Gestures

VLC / MX Player style gestures for every video on the web, in fullscreen too:

| Drag | Does |
|---|---|
| Sideways, anywhere on the video | Scrub. Slow drags move frame by frame (about 2 px per frame), fast drags cover much more. The readout shows how far and where you are. |
| Up / down on the **right** half | Volume, 0–100%. All the way down mutes. |
| Up / down on the **left** half | Brightness, 10–150%. |

A plain click still does what the site normally does (play/pause). A drag needs 12 px of movement to start, and the site doesn't see the click a drag would leave behind, so scrubbing won't pause the video. Drags that start on the site's own buttons or progress bar are left alone.

The extension icon turns the gestures off and on everywhere (a badge shows "off").

## Install (Brave or Chrome)
Open `brave://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder. Already open tabs need a reload.

## Test
    cd test && npm i && npm test        # CHROME=/snap/bin/brave for Brave; needs ffmpeg

## Notes
- Mouse and touchpad only. On a touchscreen the page scrolls instead.
- Brightness is per video and resets when the page reloads. Volume is set on the video itself, so the site's own volume slider may not move with it.
- Netflix is known to show an error when a video is seeked from outside its player, so scrubbing may not work there. Volume and brightness should.
- Volume can't go above 100%. A boost would need the browser's audio processing, which goes silent on many sites' videos.
