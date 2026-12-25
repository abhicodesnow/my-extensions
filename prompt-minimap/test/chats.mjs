// Stand-ins for the three sites, built like the real ones: far-away messages are taken off the page and put back as you scroll.
const page = (body, script) => `<!doctype html><meta charset=utf-8><style>*{box-sizing:border-box}html,body{margin:0;height:100%}body{font:15px/1.5 sans-serif;display:flex;background:#212121;color:#eee}
  nav{width:200px;background:#171717}.chat{flex:1;overflow-y:auto;height:100vh;position:relative}.u{background:#333;border-radius:16px;padding:10px 14px;margin:10px 0 10px 40%}.a{margin:0 10% 20px 5%;background:#262626}.sr{position:absolute;clip-path:inset(50%)}</style>
  <nav>chats</nav>${body}<script>
  // The conversation: n questions, with different answer lengths. Every 7th question is just "continue" (repeats are common).
  window.make = (name, n) => [...Array(n)].map((_, i) => ({ id: name + '-' + (i + 1), q: (i + 1) % 7 ? name + ' question ' + (i + 1) : 'continue', h: 300 + (i * 397) % 1900 }));
  window.el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const k in attrs) e.setAttribute(k, attrs[k]); e.append(...kids); return e; };
  window.chat = document.querySelector('.chat');
  ${script}</script>`;

// ChatGPT, signed in: every turn keeps an empty shell (labelled, except in the bottom-up version, to test without that help); only shells near the screen are filled. Unmeasured ones are guessed at 200 px.
const chatgpt = (reverse) => page(`<div class=chat style="${reverse ? 'display:flex;flex-direction:column-reverse' : ''}"><div id=thread></div></div>`, `
  let turns = []; const known = {}; const thread = document.getElementById('thread');
  function draw() { const v = chat.getBoundingClientRect(); for (const s of thread.children) { const r = s.getBoundingClientRect(), near = r.bottom > v.top - 500 && r.top < v.bottom + 500, t = s.t;
    if (near && !s.firstChild) { s.append(el('div', { 'data-message-author-role': 'user', 'data-message-id': t.id }, el('div', { class: 'u whitespace-pre-wrap' }, t.q)), el('div', { 'data-message-author-role': 'assistant', class: 'a', style: 'height:' + t.h + 'px' }, 'Answer to ' + t.id)); s.style.height = ''; }
    if (!near && s.firstChild) { s.style.height = s.offsetHeight + 'px'; s.replaceChildren(); } } }
  window.load = (list) => { turns = list; thread.replaceChildren(...turns.map((t) => Object.assign(el('div', { ${reverse ? '' : "'data-turn-id-container': t.id, "}style: 'height:200px' }), { t }))); for (let i = 0; i < 6; i++) { chat.scrollTop = ${reverse ? 0 : 1e9}; draw(); } };
  chat.addEventListener('scroll', () => requestAnimationFrame(() => setTimeout(draw, 20))); load(make('gpt', 60));
  window.open2 = () => { history.pushState(null, '', '/c/second-chat-222'); setTimeout(() => load(make('other', 12)), 1500); };
  window.ask = (q) => { load([...turns, { id: 'new-' + turns.length, q, h: 700 }]); };
  window.edit = (k, q) => { load([...turns.slice(0, k), { id: 'edited-' + k, q, h: 900 }]); };`);

// Claude: rows placed at guessed heights inside one tall box; far rows are removed completely.
const claude = page('<div class=chat data-autoscroll-container=true><div id=sizer style="position:relative"></div></div>', `
  const sizer = document.getElementById('sizer'); const msgs = make('claude', 50).flatMap((t) => [{ user: t.q }, { a: t.id, h: t.h }]), size = msgs.map((m) => (m.user ? 60 : 500));
  function draw() { const top = chat.scrollTop - 600, bottom = chat.scrollTop + chat.clientHeight + 600; let y = 0; const keep = new Set();
    msgs.forEach((m, i) => { if (y + size[i] > top && y < bottom) { keep.add(i); let r = sizer.querySelector('[data-index="' + i + '"]');
        if (!r) { r = el('div', { 'data-index': i, style: 'position:absolute;left:0;right:0' }, m.user ? el('div', { 'data-testid': 'user-message', class: 'u' }, el('p', {}, m.user)) : el('div', { 'data-testid': 'assistant-message', class: 'a', style: 'height:' + m.h + 'px' }, m.a)); sizer.append(r); }
        r.style.transform = 'translateY(' + y + 'px)'; const real = r.offsetHeight + (m.user ? 20 : 20); if (real !== size[i]) { if (y < chat.scrollTop) chat.scrollTop += real - size[i]; size[i] = real; queueMicrotask(draw); } }
      y += size[i]; });
    sizer.style.height = y + 'px'; for (const r of [...sizer.children]) if (!keep.has(+r.dataset.index)) r.remove(); }
  chat.addEventListener('scroll', () => requestAnimationFrame(draw)); setTimeout(() => { draw(); for (let i = 0; i < 8; i++) { chat.scrollTop = 1e9; draw(); } }, 700);`);

// Gemini: only the last 10 questions at first; reaching the top loads 10 older ones, half a second later.
const gemini = page('<infinite-scroller class="chat chat-history" style="display:block"></infinite-scroller>', `
  const all = make('gem', 35); let from = 25, loading = false;
  const row = (t) => el('div', { class: 'conversation-container', id: 'c' + t.id.replace('-', '') + 'f0' }, el('user-query', { style: 'display:block' }, el('span', { class: 'sr' }, 'You said'), el('div', { class: 'query-text u' }, el('p', { class: 'query-text-line' }, t.q))), el('model-response', { class: 'a', style: 'display:block;height:' + t.h + 'px' }, 'Reply'));
  setTimeout(() => { chat.append(...all.slice(from).map(row)); chat.scrollTop = 1e9; }, 700); // like the real one: drawn a moment after the page loads
  chat.addEventListener('scroll', () => { if (chat.scrollTop < 5 && from && !loading) { loading = true; setTimeout(() => { const old = chat.scrollHeight; from = Math.max(0, from - 10); chat.prepend(...all.slice(from, from + 10).map(row)); chat.scrollTop += chat.scrollHeight - old; loading = false; }, 500); } });`);

// ChatGPT's newer page (seen signed out): a plain list, nothing removed.
const chatgptNew = page('<div class=chat><ol data-conversation-transcript></ol></div>', `
  const ol = document.querySelector('ol'); for (const t of make('list', 9)) ol.append(el('li', { 'data-message-role': 'user', id: 'aa11-' + t.id }, el('h4', { 'aria-label': 'You said:' }), el('p', { 'data-user-message-copy': '', class: 'u' }, t.q)), el('li', { 'data-message-role': 'assistant', id: 'bb22-' + t.id, style: 'height:' + t.h + 'px' }, 'Reply'));
  chat.scrollTop = 1e9;`);

export const chats = { 'chatgpt.com/c/first-chat-111': chatgpt(false), 'chatgpt.com/c/reverse-chat-333': chatgpt(true), 'chatgpt.com/share/newer-page-444': chatgptNew, 'claude.ai/chat/claude-chat-555': claude, 'gemini.google.com/app/gemini-chat-666': gemini };
