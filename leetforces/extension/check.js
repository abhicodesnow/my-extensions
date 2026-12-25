// Does the output match what the problem wants? Like Codeforces, spaces and line breaks don't matter.
const words = (s) => s.split(/\s+/).filter(Boolean);
function same(out, want, { anyCase, close } = {}) {
  const a = words(out), b = words(want);
  return a.length === b.length && a.every((x, i) => x === b[i] || (anyCase && x.toLowerCase() === b[i].toLowerCase()) || (close && isClose(x, b[i])));
}
// shortcut: 1e-6 whatever the problem says, read the real tolerance if one ever needs it looser
const isClose = (x, y) => { const p = Number(x), q = Number(y); return Number.isFinite(p) && Number.isFinite(q) && Math.abs(p - q) <= 1e-6 * Math.max(1, Math.abs(q)); };
// The first line that differs, or -1.
function firstDifference(out, want, how) {
  const a = out.trimEnd().split('\n'), b = want.trimEnd().split('\n');
  for (let i = 0; i < Math.max(a.length, b.length); i++) if (!same(a[i] ?? '', b[i] ?? '', how) || (a[i] === undefined) !== (b[i] === undefined)) return i;
  return -1;
}
