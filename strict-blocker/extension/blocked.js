const why = new URLSearchParams(location.search), adult = why.has('adult');
const LINES = ['You decided this earlier, with a clear head. Trust that.', 'The urge will pass whether you act on it or not. Stand up and move for a minute.', 'You just kept a promise to yourself.'];
document.querySelector('h1').textContent = adult ? 'Not today.' : `“${why.get('entry')}” is blocked`;
document.querySelector('p').textContent = adult ? LINES[Math.floor(Math.random() * LINES.length)] : 'You chose to stay away from this. Go do the thing you actually wanted to do.';
