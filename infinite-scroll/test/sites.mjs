// Small made-up sites with the usual kinds of pagination.
const page = (head, body) => `<!doctype html><html><head><meta charset=utf-8>${head}<style>body{margin:0;font:16px sans-serif} .wrap{display:flex} main{flex:1;padding:0 20px}</style></head><body>${body}</body></html>`;
const menu = `<header><ul class=menu>${[...Array(8)].map((_, i) => `<li><a href="/m${i}">Menu ${i}</a></li>`).join('')}</ul></header>`;

export function site(url) {
  const u = new URL(url, 'http://x');
  const n = (k, d) => +(u.searchParams.get(k) ?? d);
  if (u.pathname.startsWith('/blog/page/')) { // "Older posts" text link, 4 pages
    const p = +u.pathname.split('/')[3];
    const posts = [...Array(5)].map((_, i) => `<article class=post style="height:300px"><h2><a href="../../post/${p}-${i}">Post ${p}-${i}</a></h2><p>${'Words about this post. '.repeat(12)}</p></article>`).join('');
    return page('', `${menu}<main id=content>${posts}<nav class=pagination>${p > 1 ? `<a href="/blog/page/${p - 1}">« Newer</a>` : ''} ${p < 4 ? `<a href="/blog/page/${p + 1}">Older posts »</a>` : ''}</nav></main><footer>footer</footer>`);
  }
  if (u.pathname === '/forum') { // numbered pages, current page in <b>, 5 pages, a long sidebar menu
    const p = n('page', 1);
    const rows = [...Array(20)].map((_, i) => `<tr class=row${(i % 2) + 1}><td><a href="t?id=${p}-${i}">Topic ${p}-${i}</a></td><td>${'reply text '.repeat(5)}</td></tr>`).join('');
    const pages = [1, 2, 3, 4, 5].map((k) => (k === p ? `<b>${k}</b>` : `<a href="?page=${k}">${k}</a>`)).join(' ');
    return page('', `<div class=wrap><div class=sidebar style="width:180px"><ul>${[...Array(40)].map((_, i) => `<li><a href="/c${i}">Category ${i}</a></li>`).join('')}</ul></div>
      <main><table class=topics><thead><tr><th>Topic</th><th>Last post</th></tr></thead><tbody>${rows}</tbody></table><div class=pages>Pages: ${pages}</div></main></div>`);
  }
  if (u.pathname === '/shop') { // <link rel=next>, a grid, lazy images with relative addresses, 3 pages
    const p = n('p', 1);
    const items = [...Array(12)].map((_, i) => `<li class=product><a href="item/${p}-${i}"><img width=100 height=100 src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-src="img/${p}-${i}.png"><span>Product ${p}-${i}</span></a></li>`).join('');
    return page(p < 3 ? `<link rel=next href="/shop?p=${p + 1}">` : '', `${menu}<main><ul class=products style="display:grid;grid-template-columns:repeat(4,1fr);gap:20px;list-style:none;padding:0">${items}</ul></main>`);
  }
  if (u.pathname === '/search') { // an icon-only "›" with an aria-label, 30 pages
    const s = n('start', 0), p = s / 10 + 1;
    const results = [...Array(10)].map((_, i) => `<div class=result style="height:140px"><a href="/r/${p}-${i}"><h3>Result ${p}-${i}</h3></a><span>${'snippet text '.repeat(10)}</span></div>`).join('');
    return page('', `<main><div id=results>${results}</div><div id=foot>${p < 30 ? `<a aria-label="Next page" href="/search?q=x&start=${s + 10}">›</a>` : ''}</div></main>`);
  }
  if (u.pathname === '/drawn' || u.pathname === '/guarded' || u.pathname === '/denied') {
    // Results drawn by a script, the same promoted card first on every page, arrow links without text, and a "1 2 3 … 9" bar.
    const p = n('page', 1);
    const bar = [1, 2, 3, 9].map((k) => `<a class="page${k === p ? ' active' : ''}" href="?page=${k}">${k}</a>`).join(' ');
    const draw = `<script>setTimeout(() => { const g = document.getElementById('grid');
      g.innerHTML = '<div class=card style="height:200px">Sponsored: the same on every page</div>' + [...Array(11)].map((_, i) => '<div class=card style="height:200px"><a href="/v/${p}-' + i + '">Video ${p}-' + i + '</a></div>').join(''); }, 300);
      if (top !== self) top.location = self.location.href; // tries to break out of frames<\/script>`;
    return page('', `<main><div id=grid class=grid style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px"></div>
      <div class=pager><a class=arrow href="?page=${Math.max(1, p - 1)}"><svg width=10 height=10></svg></a> ${bar} <a class=arrow href="?page=${p + 1}"><svg width=10 height=10></svg></a></div></main>${draw}`);
  }
  if (u.pathname === '/amz') { // like Amazon: labelled page links, extra blocks mixed into the results, the page bar inside the list
    const p = n('page', 1);
    const results = [...Array(16)].map((_, i) => `<div class="sg-col-inner s-result-item" data-component-type="s-search-result" style="height:250px"><h2><a href="/dp/${p}-${i}">Heater ${p}-${i}</a></h2><script src="/widget.js"></script><script>window.ran = (window.ran ?? 0) + 1</script><span>₹399 FREE delivery</span></div>`).join('');
    const nums = [1, 2, 3].map((k) => (k === p ? `<span class="s-pagination-item s-pagination-selected" aria-label="Current page, page ${k}">${k}</span>` : `<a class="s-pagination-item" aria-label="Go to page ${k}" href="/amz?page=${k}">${k}</a>`)).join('');
    const nextLink = p < 3 ? `<a class="s-pagination-item s-pagination-next" aria-label="Go to next page, page ${p + 1}" href="/amz?page=${p + 1}">Next<svg width=8 height=8></svg></a>` : '<span class=s-pagination-next>Next</span>';
    return page('', `<div id=search><div class="s-main-slot s-result-list">
      <div class="s-widget sponsored" data-component-type="s-messaging-widget" style="height:120px">Sponsored brands</div>${results}
      <div class="s-widget related" data-component-type="s-related-searches" style="height:160px">Related searches</div>
      <div class="s-pagination-container"><span class=s-pagination-strip><a aria-label="Go to previous page" href="/amz?page=${p - 1}">Previous</a>${nums}${nextLink}</span></div>
      <div class="s-widget help" data-component-type="s-help" style="height:90px">Need help?</div><div class="s-placeholder" style="display:none"></div></div></div>`);
  }
  if (u.pathname === '/risky') { // result cards full of things that load or run code, all pointing at outside addresses
    const p = n('page', 1), ext = 'https://cdn.example.com';
    const card = (i) => `<div class=card style="height:260px"><a href="/v/${p}-${i}" onclick="go()">Item ${p}-${i}</a>
      <script src="${ext}/a.js"></script><script>window.x = 1</script><script type=module src="${ext}/m.js"></script>
      <link rel=preload as=script href="${ext}/p.js"><link rel=modulepreload href="${ext}/mp.js"><link rel=stylesheet href="/style.css">
      <img src="/img/${p}-${i}.png" onerror="oops()" onload="track()"><a href="javascript:void(0)">menu</a>
      <svg width=10 height=10><script href="${ext}/svg.js"></script><a href="javascript:alert(1)"><rect width=5 height=5></rect></a></svg>
      <iframe srcdoc="<script src='${ext}/f.js'></script>" width=10 height=10></iframe><object data="${ext}/o.swf" width=10 height=10></object>
      <noscript><script src="${ext}/n.js"></script></noscript><template><script src="${ext}/t.js"></script></template></div>`;
    return page('', `<main><div id=grid>${[...Array(8)].map((_, i) => card(i)).join('')}</div>${p < 3 ? `<a rel=next href="/risky?page=${p + 1}">Next</a>` : ''}</main>`);
  }
  if (u.pathname === '/post') return page('', `${menu}<main><article>${'<p>A paragraph of a single blog post with enough words to be a paragraph.</p>'.repeat(30)}</article><a rel=next href="/post2">Next post</a></main>`);
  if (u.pathname === '/plain') return page('', `<main>${'<div class=card style="height:300px">card</div>'.repeat(10)}</main>`);
  return null;
}
