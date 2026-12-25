// Used by both the counter and the city page.
const dayOf = (t) => `d:${new Date(t).toLocaleDateString('en-CA')}`; // each day is saved on its own: { 'd:2026-12-25': { 'youtube.com': seconds } }
const hostOf = (url) => /^https?:/.test(url) ? new URL(url).hostname.replace(/^(www|m)\./, '') : null;
