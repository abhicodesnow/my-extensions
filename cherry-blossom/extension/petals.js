// Settings and timing follow sakura-js by Jeroen Hammann (MIT),
// https://github.com/jhammann/sakura. As there, a higher fallSpeed is slower.
globalThis.blossomDefaults ??= { enabled: true, fallSpeed: 1, maxSize: 14, delay: 300, colors: ['#ffb7c5', '#ffd9e0', '#e89bb0'] };

(() => {
  if (globalThis.blossomLoaded) return;
  globalThis.blossomLoaded = true;

  const MOST = 250; // petals at once, so slow falls with a short delay stay smooth
  const random = (min, max) => min + Math.random() * (max - min);
  const inPopup = location.protocol === 'chrome-extension:';

  // Outside <body> and in a shadow root, so page styles and scripts don't meet the petals.
  const host = document.createElement('cherry-blossom');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = `all:initial!important;position:fixed!important;inset:0!important;overflow:clip!important;pointer-events:none!important;z-index:${inPopup ? 0 : 2147483647}!important`;
  const sky = host.attachShadow({ mode: 'closed' });

  let settings = blossomDefaults, timer = 0;

  function drop() {
    const { fallSpeed, maxSize, colors } = settings;
    const height = random(maxSize * 0.7, maxSize), width = height * random(0.75, 1);
    const color = colors[Math.floor(Math.random() * colors.length)];
    const petal = document.createElement('div');
    petal.style.cssText = `position:absolute;top:0;left:${random(-10, 100)}%;width:${width}px;height:${height}px;border-radius:${maxSize}px ${random(1, width / 4)}px;background:linear-gradient(120deg,${color},color-mix(in srgb,${color},white 35%))`;
    sky.append(petal);

    const tilt = random(-5, 95);
    petal.animate({ rotate: [`${tilt}deg`, `${tilt + random(28, 46)}deg`] },
      { duration: random(1000, 2000), iterations: Infinity, direction: 'alternate', easing: 'ease-in-out' });
    petal.animate({ translate: [`0 -${maxSize * 2}px`, `${random(-35, 35)}vw 100vh`], opacity: [0.9, 0.2] },
      { id: 'fall', duration: (innerHeight * 0.007 + random(0, 5)) * fallSpeed * 1000 }).onfinish = () => petal.remove();
  }

  function rain() {
    clearTimeout(timer);
    // The id disappears when the extension is updated, disabled or removed.
    if (!chrome.runtime?.id) return host.remove();
    if (!settings.enabled) { sky.replaceChildren(); return host.remove(); }
    if (!host.isConnected) document.documentElement.append(host);
    if (!document.hidden && sky.childElementCount < MOST) drop();
    timer = setTimeout(rain, settings.delay);
  }

  function apply(next) {
    const pace = settings.fallSpeed / next.fallSpeed;
    if (pace !== 1) for (const a of sky.getAnimations()) if (a.id === 'fall') a.playbackRate *= pace;
    settings = next;
    rain();
  }

  chrome.storage.local.get(blossomDefaults).then(apply);
  chrome.storage.onChanged.addListener(() => chrome.storage.local.get(blossomDefaults).then(apply));
  addEventListener('beforeprint', () => sky.replaceChildren());
})();
