# Download Bubble

When a download finishes, a small card pops up in the bottom-right corner of the page you're on for 5 seconds.

| Do | What happens |
|---|---|
| **Drag the thumbnail** | Drags the real file, as if from your file manager: drop it into a chat, an email, an upload box or a folder |
| **Ctrl+C** while it shows | A picture goes on the clipboard as a picture (paste it into WhatsApp, Gmail, Slack…). Any other file copies its full path, which you can paste into a file picker (Ctrl+L, then paste) |
| Point at it | It stays open; it closes 4 seconds after you move away |
| Click the thumbnail | Opens the file |
| Toolbar icon | Shows your last download again, any time |

- Ctrl+C is only taken over while the card is showing **and** you have nothing selected, so copying text works as usual.
- On pages where a card can't appear (the new tab page, `brave://` pages, the PDF viewer), it opens under the toolbar icon instead.
- Picture previews and picture copying read the downloaded file. That needs **Allow access to file URLs**, which is on by default for an extension you load unpacked. If it's off, the card shows the file's icon and tells you where to turn it on.
- Private: the website you're on never sees the downloaded file or its name. Only the extension's own parts pass it around, and a website can't open the card itself.

## Install (Brave or Chrome)
Open `brave://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder. Tabs that were already open need a reload.

## Test
    cd test && npm i && npm test        # CHROME=/snap/bin/brave for Brave; PART=1 or 2 for one half; needs ffmpeg

Not covered by the test: dragging (it's the operating system's drag-and-drop, which a test browser can't do), and clicking to open (it would open the file on your desktop).
