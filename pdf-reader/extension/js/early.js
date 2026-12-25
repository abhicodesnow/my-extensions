// Before anything is drawn: the last theme (so a dark page never flashes white), and never run inside someone else's page.
if (window.top !== window) { document.documentElement.remove(); throw new Error('not in a frame'); }
document.documentElement.dataset.theme = localStorage.theme || 'light';
