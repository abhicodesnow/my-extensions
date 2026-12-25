# Infinite Pages

Scroll past the last result and the next page is already there. It works on search results, forums, blogs and shops that have "Next" or "1 2 3 …" pages. A thin **Page 2** line marks where each page starts, and clicking it opens that page the normal way.

## Install (Brave or Chrome)
Open `brave://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder. Already open tabs need a reload.

## How it works
- **Finding the next page.** It looks for a `rel=next` link first, then a link saying Next / › / Older posts (in a few languages), then the number after the current page in a "1 2 3" bar. "More" counts only when the address looks like a page number.
- **Finding the results.** It picks the list that is wide, tall and made of many similar items of similar size. Menus, sidebars, headers and footers are skipped. Only that list's items are joined, so tables stay tables and grids stay grids.
- **Memory.** Only one page is fetched at a time, and only when you're within about three screens of the bottom. Pages far above or below you are packed into an empty block of the same height. They are rebuilt when you scroll back, so the scroll bar stays accurate and a long session doesn't pile up thousands of results.
- Joined pages get working links and images, including images that load lazily.
- **Hard sites.** If the site refuses the background request (bot protection) or draws its results with scripts, the next page is loaded in a hidden, sandboxed frame instead. That looks like a normal visit, and the site's scripts get to run. The frame can't redirect your tab or open popups, its videos are muted, and it's removed as soon as the results are taken.
- Page lines use the site's own page numbers, so starting on page 2 joins "Page 3".
- The badge shows how many pages are joined. **Click the icon to turn it off for the current site**; it's remembered.

## Test
    cd test && npm i && npm test        # CHROME=/snap/bin/brave for Brave; PART=3 also tries a few real sites

## Limits
- "Load more" *buttons* can't be joined, and neither can sites that refuse background requests **and** block framing. You'll see **Open page 3 · *the reason*** instead, and the link still works.
- Things the site's own scripts add to the results, like like-buttons or hover previews, don't work on joined pages. Plain links do.
- The address bar keeps page 1's address.
