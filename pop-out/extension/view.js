// Shows one part of the live picture of the tab. Nothing is recorded or sent.
const $ = (id) => document.getElementById(id);
const video = $('video');
let place, movedAt = 0, scale = 1;

// The picture has a fixed shape, with the tab centred in it between black bars. This gives its size in page pixels and the bars.
function picture() {
  const k = Math.min(video.videoWidth / place.across, video.videoHeight / place.down);
  const w = video.videoWidth / k, h = video.videoHeight / k;
  return { k, w, h, left: (w - place.across) / 2, top: (h - place.down) / 2 };
}

function layout() {
  if (!place || !video.videoWidth) return;
  scale = Math.min(innerWidth / place.w, innerHeight / place.h);
  const w = place.w * scale, h = place.h * scale;
  Object.assign($('crop').style, { left: `${(innerWidth - w) / 2}px`, top: `${(innerHeight - h) / 2}px`, width: `${w}px`, height: `${h}px` });
  const p = picture();
  Object.assign(video.style, { left: `${-(place.x + p.left) * scale}px`, top: `${-(place.y + p.top) * scale}px`, width: `${p.w * scale}px`, height: `${p.h * scale}px` });
}

// The browser only draws what's on screen in the tab. Once the part scrolls away, the last good picture stays.
function keepStill() {
  if (!place?.seen || !video.videoWidth || performance.now() - movedAt < 400) return; // while it moves, picture and place don't match
  const { k, left, top } = picture();
  const still = $('still');
  still.width = Math.round(place.w * k);
  still.height = Math.round(place.h * k);
  still.getContext('2d').drawImage(video, (place.x + left) * k, (place.y + top) * k, still.width, still.height, 0, 0, still.width, still.height);
}

// Comes from the page's tab. A site could fake it, but only to move the crop around its own picture.
addEventListener('message', ({ data }) => {
  if (data.seen) { place = data; movedAt = performance.now(); layout(); } else if (place) place.seen = false;
  $('still').hidden = $('note').hidden = Boolean(data.seen);
  $('crop').hidden = !data.seen;
  $('note').textContent = data.seen ? '' : 'Paused. Scroll it back into view in its tab.';
});
addEventListener('resize', layout);

const point = (e) => ({ x: place.x + (e.clientX - $('crop').offsetLeft) / scale, y: place.y + (e.clientY - $('crop').offsetTop) / scale });
$('crop').onclick = (e) => parent.postMessage(point(e), '*');
$('crop').addEventListener('wheel', (e) => parent.postMessage({ ...point(e), scroll: e.deltaY }, '*'), { passive: true });

let attempt = 0;
async function connect() {
  const mine = ++attempt;
  const { id, error } = await chrome.runtime.sendMessage('stream');
  if (error) throw new Error(error);
  const stream = await navigator.mediaDevices.getUserMedia({ video: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: id, maxWidth: 2560, maxHeight: 1440, maxFrameRate: 30 } } });
  if (mine !== attempt) return stream.getTracks().forEach(t => t.stop()); // too late, the next attempt has begun
  video.srcObject = stream;
  await video.play();
}

(async () => {
  for (;;) {
    try {
      // Now and then Brave starts the picture but never sends any of it.
      await Promise.race([connect(), new Promise((_, no) => setTimeout(no, 2000, new Error('the browser sent no picture')))]);
      break;
    } catch (e) {
      video.srcObject?.getTracks().forEach(t => t.stop());
      video.srcObject = null;
      if (attempt < 5) continue;
      attempt++;
      $('note').hidden = false;
      $('note').textContent = `Couldn't show this: ${e.message}`;
      return;
    }
  }
  setInterval(keepStill, 500);
  parent.postMessage('ready', '*');
})();
