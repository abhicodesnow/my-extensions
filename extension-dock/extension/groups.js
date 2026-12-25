// Which group a new extension goes in, by its name. First match wins. You can move it anywhere afterwards.
const GUESS = [
  ['Focus & safety', /strict blocker|lock-?in|shield|adblock|ad ?blocker|ublock|privacy|guard/i],
  ['Look & sound', /dark|theme|remix|blossom|stardust|ambient|cursor|petal|equali[sz]er/i],
  ['Video', /video|youtube|vlc|pop out|fullscreen|gif|stream|player/i],
  ['Tabs & downloads', /\btabs?\b|side by side|infinite|download|drive|handoff/i],
  ['Study & code', /pdf|spotmark|prompt|snip|clipboard|companion|\bcf\b|codeforces|leetcode|contest|chess|transcript|note|read|\bask\b/i],
];
const OTHER = 'Other';
// Switching these off here would be a one-click way around them.
const LOCKED = ['Strict Blocker', 'Lock-In Mode'];

// Your saved groups with everything installed in them: removed extensions drop out, new ones are placed by name.
function arrange(saved, installed) {
  const groups = (saved ?? GUESS.map(([name]) => ({ name, ids: [] }))).map((g) => ({ ...g, ids: g.ids.filter((id) => installed.some((e) => e.id === id)) }));
  const placed = new Set(groups.flatMap((g) => g.ids));
  for (const e of installed.filter((x) => !placed.has(x.id)).sort((a, b) => a.name.localeCompare(b.name))) {
    const name = GUESS.find(([, words]) => words.test(e.name))?.[0];
    let to = groups.find((g) => g.name === name) ?? groups.find((g) => g.name === OTHER);
    if (!to) groups.push(to = { name: OTHER, ids: [] });
    to.ids.push(e.id);
  }
  return groups;
}
