// Identifies a page. A fragment only counts when the app uses it for routing.
function pageKey(url) {
  const u = new URL(url);
  return u.origin + u.pathname + u.search + (/^#!?\//.test(u.hash) ? u.hash : '');
}
