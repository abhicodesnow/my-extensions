# Extension Dock

One toolbar button (Alt+X) that holds the icons of all your extensions, sorted into groups. The extensions themselves stay separate: own button, own shortcut, own settings.

- **Click** an icon to open that extension.
- **Right-click** for its settings, to turn it off or on, or to move it to another group.
- **Drag** icons between groups. The ⋯ next to a group renames, moves or deletes it.

## What a click can do

Browsers don't let one extension press another's button. The other extensions in this repo answer the dock (`onMessageExternal` at the end of each `background.js`, for the dock's fixed id only):

- `how: 'open'`: its popup or page opens.
- `how: 'toggle'`: it has no window, so a click switches it, as its own button does.
- `how: 'key'`: it needs a real click or its shortcut to see the page, so the dock shows the shortcut.

A new extension needs that listener too. If its manifest has `externally_connectable`, add the dock's id there. Extensions from the store can't be opened from here; the dock offers their settings.

Strict Blocker and Lock-In Mode can't be turned off from the dock.

## Install

`brave://extensions` → Developer mode → Load unpacked → `extension/`. Reload the other extensions from this repo once so they can answer.

## Test

`cd test && npm install && npm test` (`CHROME=/snap/bin/brave npm test` for Brave).
