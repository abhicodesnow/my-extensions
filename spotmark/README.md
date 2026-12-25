# Spotmark

Bookmark an exact spot in a long page, such as one message in a long AI chat, and jump straight back to it.

- **Alt+B** saves the selected text, or the text under the mouse. Right-click > **Bookmark this spot** does the same.
- **Alt+J**, or the icon, lists your bookmarks, with this page's first. Click one to open the page and go to that spot; × deletes it.

It finds the spot by its text, so it still works after the page loads again. Bookmarks stay in this browser.

## Install (Brave or Chrome)
Open `brave://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder.

## Test
    cd test && npm i && npm test        # CHROME=/snap/bin/brave for Brave
