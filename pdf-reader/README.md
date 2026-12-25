# Clean PDF Reader

Opens every PDF you visit, online or on your disk, in a calm reading view instead of the browser's own viewer. Press **E** to edit it. Everything happens on your computer.

## Install (Brave or Chrome)
Open `brave://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the `extension` folder. Then open any PDF. For PDFs on your disk, **Allow access to file URLs** must be on in the extension's details (it is by default for unpacked extensions). The toolbar icon opens an empty reader: drop a file in, or pick a recent one.

For **Replace** (writing over the original file), run `helper/install.sh` once and reload the extension. The browser can't write to your files itself, so Brave starts this small helper when you press Replace, for this extension only; nothing runs in the background. It's made for Brave from the Snap Store. `helper/install.sh remove` takes it out; run it again if you move this folder.

## Open every PDF with it
PDFs on the web open in it already. For files you double-click, make Brave the program for PDFs: right-click any PDF in Files > **Open With…** > **Brave Web Browser** > turn on **Always use for this file type**. Or in a terminal:

    xdg-mime default brave_brave.desktop application/pdf      # back again: org.gnome.Papers.desktop

Brave from the Snap Store can't read hidden folders or `/tmp`; for USB drives, run `sudo snap connect brave:removable-media` once.

## Reading
| | |
|---|---|
| **T** | Next theme: Light, Soft paper, Warm sepia, Dark, Midnight (true black). Photos and coloured charts keep their real colours; scans and black-on-white drawings follow the theme |
| **M** | Trim the white margins, or put them back. Pages with something unusually wide are trimmed less, so nothing is cut |
| **Double-click a column** | Zoom to it. **C** (or Space at its end) goes to the next column, **Shift+C** back, **Esc** or another double-click returns |
| **\\** | Split view: two places in the same PDF, side by side |
| **O** | Pages, outline and attached files. If a PDF has no outline, one is worked out from its headings |
| **+ − 0** | Zoom; fit width or page |

The toolbar at the bottom fades while you scroll and returns when you move the mouse. Point at any button for its name and key; **?** lists all the keys. Your page, position, zoom, margins and split come back next time. PDFs are recognised by their contents, so this works across links and copies on your disk.

## Finding your way
| | |
|---|---|
| **P** | Pin this place on the scroll bar (again to unpin). Click a pin to go there, right-click to remove it, **[** and **]** step through them |
| **B** | Back to where you were before a jump |
| **Point at a link** like Fig. 3 or [12] | See its target in a card. Click the card's top edge to go there |
| **Ctrl+F** | Search. Every match is a tick along the scroll bar |

## Taking things out
| | |
|---|---|
| **Select text**, then **1 2 3 4** | Highlight in yellow, green, blue or pink. Click a highlight to recolour it, add a note or delete it |
| **N**, then click | Sticky note |
| **Hold S and drag** | Copy an area as a sharp picture (300 dpi). The message then offers its text too: from the PDF if it has any, otherwise read from the picture on your computer |
| **Comments panel (A)** | Save as Markdown grouped by page, copy, or send to Google Drive |

**Google Drive** needs a Client ID, as in *Downloads to Drive*, and you can use the same one. The first time, the reader shows an address to add under **Authorised redirect URIs** of that client in Google Cloud Console. It can only see files it made itself.

## Editing (E)
Pages, outline and files on the left; tools, comments and properties on the right. Colour, thickness, font and so on appear below the tools when the one you picked uses them. **Read** (or **E**) goes back.

| | |
|---|---|
| **G** | All pages at once: drag to reorder, **R** to turn, **Ctrl+D** to duplicate, **Backspace** to delete. Drop PDFs or pictures between two pages. Pick pages by clicking or by typing `1-3, 7`; then extract, split, insert blank, lined or grid pages, or add page numbers, headers, Bates numbers and watermarks |
| **Fill in** | Works on real form fields, and on printed lines and boxes, which it finds by looking at the page. Tab goes to the next one |
| **New signature** | Draw it, type it, or use a photo (the paper is taken away). It's kept for next time |
| **Edit text** | Click a line and type. The nearest of the standard fonts is used, so it can look slightly different |
| **Redact** | Takes the words, and that part of any picture, out of the file for good when you save. Until then you can undo it |
| **Mark up** | Highlight, underline, strike out, squiggly, **D** draw, shapes, callouts, notes, stamps, **X** text, pictures; measuring, with a scale you set |
| **A** | Comments: search, filter, tick as resolved |
| **Document** | Make smaller, password and limits, remove them, make a scan searchable (OCR), compare with another PDF, export pages as pictures, text, Markdown or tables as CSV |
| **Ctrl+Z / Ctrl+Y** | Undo and redo, over all of it |
| **Ctrl+S** | Save to your downloads. **Ctrl+Shift+S** for options: name, pages, size, password, and comments as editable or part of the page |
| **Replace** | Puts your changes in the original file, for PDFs opened from your disk. It warns you first: **this can't be undone**, and there is no backup. A password to open stays; limits on printing or copying don't. If something else changed the file after you opened it, it's left alone |

## Good to know
- Everything stays on your computer: places, highlights and OCR. Nothing is sent anywhere unless you press "To Google Drive".
- Links that a site marks as downloads still download. PDFs embedded inside a web page keep the browser's viewer. **⋯ > Open in the browser's own viewer** is there for any PDF that misbehaves.
- The reader asks the site for the file again after the browser found it's a PDF. A link that works only once may fail; so may a PDF that's the answer to a form.
- Your original file is only changed by **Replace**; saving makes a new one in your downloads. Until you save, highlights and comments are kept in the browser, but changes to pages and text are not. It warns you before you close.
- Saved comments are standard PDF ones that other programs show. Open the file here again and you can go on editing them.
- Making a file smaller works on its pictures; one that is mostly text hardly shrinks. Limits on printing or copying are only a request: some programs ignore them. A password to open is real encryption (AES-256).
- Editing text changes one line at a time; the rest of the paragraph doesn't move.
- Charts drawn as lines rather than pictures are recoloured with the page, keeping their colours roughly the same.
- OCR reads English.

## Test
    cd test && npm i && npm test        # CHROME=/snap/bin/brave for Brave; PART=1 to 9 for one part (9 in Brave: TMPDIR and HELPER in a folder under ~/snap/brave/common)

`pdfjs/` is PDF.js 6.5.438 (Apache 2.0), unmodified: it shows pages. `mupdf/` is MuPDF 1.28.6, unmodified: it changes files. MuPDF is AGPL-3.0, so this extension is shared under the AGPL-3.0 too (`LICENSE`). `ocr/` is Tesseract, as in Snip Text. `fonts/`: DejaVu Sans, and Dancing Script, Great Vibes and Caveat (SIL Open Font License); their licences are beside them.
