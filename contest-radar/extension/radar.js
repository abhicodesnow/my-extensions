// The alarm script on this laptop does the work; this asks it. `change` can carry a new setting.
const radar = async (change = {}) => {
  const r = await fetch('http://127.0.0.1:38417/', { method: 'POST', headers: { 'X-Contest-Radar': '1' }, body: JSON.stringify(change), signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`The alarm script answered ${r.status}`);
  return r.json();
};
const next = (s) => s.contests.find((c) => c.on && s.sites[c.site] && c.start * 1000 > Date.now());
const short = (ms) => { const m = Math.ceil(ms / 60000); return m < 60 ? `${m}m` : m < 24 * 60 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`; };
async function badge(s) {
  const c = s && next(s), left = c && c.start * 1000 - Date.now();
  await chrome.action.setBadgeText({ text: s ? (c ? short(left) : '') : '!' });
  await chrome.action.setBadgeBackgroundColor({ color: !s || left < 3600e3 ? '#c2362b' : '#2f6f62' });
  await chrome.action.setBadgeTextColor({ color: '#fff' });
  await chrome.action.setTitle({ title: s ? (c ? `${c.name}\n${new Date(c.start * 1000).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}` : 'Contest Radar') : "Contest Radar: the laptop alarm isn't running" });
}
