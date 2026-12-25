# Hover-to-Unblur Shield for WhatsApp Web

Everything private on WhatsApp Web is blurred until you point at it: chat names, photos and previews in the list, the open chat's header, pinned messages, every message, contact info, and what you're writing when you're not in the box.

- **Point at a chat** to see that chat, or **at a message** to see that message. The empty space beside a message shows nothing.
- There's a tiny delay (0.12 s), so moving the mouse across the screen doesn't flash everything up. Leave the window and everything is hidden again.
- **Alt+H** or the toolbar icon switches it off and on (the icon says "off"). It is always on again after you restart the browser.
- Search, menus and the emoji panel are not blurred. The text you type is readable while you're in the box.

## Install (Brave or Chrome)
Open `brave://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder. Reload WhatsApp Web if it was open.

## Why it should keep working
It hides by *place*, not by a list of WhatsApp's internal names. Whatever is in the chat list, the open chat or a panel beside it is blurred, including things it has never seen. If its script failed altogether, everything would stay blurred. What it does rely on is WhatsApp keeping `#pane-side` (the chat list) and `#main` (the open chat).

## Not covered
- **Desktop notifications** show names and messages outside the page. Turn them off in WhatsApp under Settings > Notifications.
- The search box, small pop-ups and the call window.
- It's a visual shield. It reads nothing, stores only on/off, and sends nothing.

## Test
    cd test && npm i && npm test        # CHROME=/snap/bin/brave for Brave; needs openssl and internet (for the real sign-in page)
