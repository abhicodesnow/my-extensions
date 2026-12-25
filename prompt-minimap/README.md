# Prompt Minimap

A slim column of dashes on the right edge of ChatGPT, Claude and Gemini chats, one per prompt you sent. Point at it and it opens into a list; click a prompt to go straight back to it.

- The brighter dash is the prompt you're reading under now.
- **Pin** keeps the list open. Otherwise it folds away when you move off it (or press Esc).
- **Find earlier prompts.** These sites keep only the messages near you on the page, so in a long chat just the recent prompts are known at first (the count shows a `+`). This button scrolls through the chat once, fills in the rest and brings you back. Scroll yourself to stop it. Every prompt you scroll past is remembered as well.
- Follows the site's light or dark theme, and stays beside the chat when a side panel is open.

## Install (Brave or Chrome)
Open `brave://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder. Reload chats that were already open.

## Privacy
It asks for no permissions and sends nothing anywhere. It reads your prompts from the page, not through the sites' private APIs or your login. The list is kept in the tab's own storage and is gone when you close the tab.

## If a site changes its page
ChatGPT, Claude and Gemini redesign often. The names it looks for are in `SITES` at the top of `extension/minimap.js`.

## Test
    cd test && npm i && npm test        # CHROME=/snap/bin/brave for Brave; PART=1, 2 or 3 for one part; needs openssl

The tests use stand-ins that load and unload messages like the real sites do.
