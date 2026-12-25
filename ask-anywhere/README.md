# Ask Anywhere

**Ctrl+/** opens a small AI chat over any page, like Opera's. Nothing here needs billing. Choose the AI in the box:

| | Where | Needs | Free limit (Dec 2026, can change) |
|---|---|---|---|
| GPT-OSS 120B | in the box | free key from https://console.groq.com/keys | about 100 a day, then 100 on a smaller model |
| GLM 5.3 | in the box | free key from https://openrouter.ai/settings/keys | about 50 a day; its server is often busy, then Nemotron or Gemma answers and the box says so |
| Gemini Helium | in the box | free key from https://aistudio.google.com/apikey | about 20 a day, then Gemini Hydrogen (often overloaded) and 3.5 Flash-Lite |
| Claude, ChatGPT, Gemini, DeepSeek | their real website, in a small window | your normal sign-in | your normal limits there |

Load `extension/` in `brave://extensions` (Developer mode → Load unpacked). Each free AI asks for its key once. No card is needed.

The real websites don't allow being shown inside another page, so they get a small window without tabs. It uses Brave's own sign-ins, so sites you're signed in to just work. Your question is typed in for you; you press Enter. Pop Out's GNOME helper keeps the window on top. Ctrl+/ in it closes it.

- The box always starts with GPT-OSS; choose another AI in the menu.
- **Enter** asks, **Shift+Enter** starts a new line, **Esc** or Ctrl+/ closes. The chat stays until you leave, refresh or close the page, or Brave puts the tab to sleep.
- **Save** downloads the chat as a Markdown (`.md`) file: every question and answer, which AI answered, the page and the date. Only chats with the free AIs; the real websites keep their own history.
- **Use this page** (Tab) adds the page's text to your question, or only the text you selected.
- **Alt+A**, the icon or Extension Dock also open it. In code editors Ctrl+/ still comments a line, so use Alt+A there. On the browser's own pages, like a new tab, it opens in a small window.

**Limits:** long pages are cut to their first part (GPT-OSS reads the least). The free AIs can't search the web, see pictures or watch videos. A real website may change its page so the question isn't typed in; it's still in the box, to copy.

**Privacy:** questions go to the AI you choose. OpenRouter's free models and Google's free plan may keep or learn from what you send. The page's text is sent only while "Use this page" is on. The keys stay in this browser, out of reach of websites.

**Tests:** in `test/`: `npm i && npm test` (`CHROME=/snap/bin/brave` for Brave). They use pretend AIs and websites.
