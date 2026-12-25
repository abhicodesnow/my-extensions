globalThis.trailDefaults ??= {
  enabled: true, stardust: true, blooms: true,
  length: 900, thickness: 14, opacity: 85, colors: ['#f7a8c9', '#b79cf2', '#8fc9f5', '#ffd28a'],
  pointer: true, border: '#a06bf0', inside: '#ffffff',
};

(() => {
  if (globalThis.trailLoaded) return;
  globalThis.trailLoaded = true;

  const MOST = 700; // pieces on screen at once
  const random = (min, max) => min + Math.random() * (max - min);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  let settings = null;

  // Scrolling needs the whole frame, so the trail and the pointer wait for it to end.
  const REST = 150;
  let scrolled = -REST;
  const scrolling = () => performance.now() - scrolled < REST;

  // ---- Sprites, drawn once per color -----------------------------------

  function sprite(size, paint) {
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d');
    ctx.translate(size / 2, size / 2);
    paint(ctx);
    return canvas.transferToImageBitmap();
  }

  function glow(ctx, color, radius, strength) {
    const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    const alpha = (n) => color + Math.round(n * 255).toString(16).padStart(2, '0');
    shade.addColorStop(0, alpha(strength));
    shade.addColorStop(0.35, alpha(strength * 0.55));
    shade.addColorStop(1, alpha(0));
    ctx.fillStyle = shade;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  }

  const dust = (color) => sprite(48, (ctx) => {
    glow(ctx, color, 24, 0.9);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, 7);
    ctx.fill();
  });

  const star = (color) => sprite(96, (ctx) => {
    glow(ctx, color, 40, 0.8);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.lineTo(Math.cos(a) * 46, Math.sin(a) * 46);
      const inner = a + Math.PI / 4;
      ctx.quadraticCurveTo(Math.cos(inner) * 7, Math.sin(inner) * 7, Math.cos(a + Math.PI / 2) * 46, Math.sin(a + Math.PI / 2) * 46);
    }
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = '#ffffffcc';
    ctx.beginPath();
    ctx.arc(0, 0, 5, 0, 7);
    ctx.fill();
  });

  // Many thin, slightly different washes over each other, like wet paint.
  const bloom = (color) => sprite(220, (ctx) => {
    const points = Array.from({ length: 11 }, (_, i) => ({ a: (i / 11) * Math.PI * 2, r: random(52, 84) }));
    const wash = (wobble) => {
      const p = points.map(({ a, r }) => [Math.cos(a) * (r + random(-wobble, wobble)), Math.sin(a) * (r + random(-wobble, wobble))]);
      const middle = (i) => [(p[i % 11][0] + p[(i + 1) % 11][0]) / 2, (p[i % 11][1] + p[(i + 1) % 11][1]) / 2];
      ctx.beginPath();
      ctx.moveTo(...middle(0));
      for (let i = 1; i <= 11; i++) ctx.quadraticCurveTo(...p[i % 11], ...middle(i));
      ctx.closePath();
    };
    ctx.filter = 'blur(3px)';
    ctx.fillStyle = ctx.strokeStyle = color;
    for (let i = 0; i < 16; i++) { ctx.globalAlpha = 0.07; wash(22); ctx.fill(); }
    ctx.filter = 'blur(1px)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) { ctx.globalAlpha = 0.16; wash(5); ctx.stroke(); } // pigment gathers at the edge
  });

  let sprites = null;
  const makeSprites = (colors) => ({
    dust: colors.map(dust), star: colors.map(star), bloom: colors.flatMap((c) => [bloom(c), bloom(c), bloom(c)]),
  });

  // ---- Trail -----------------------------------------------------------

  // Outside <body> and in a shadow root, so page styles and scripts don't meet it.
  // As a popover it sits above dialogs and fullscreen video, and costs nothing while hidden.
  const host = document.createElement('stardust-trail');
  host.popover = 'manual';
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;background:none!important;overflow:clip!important;pointer-events:none!important;opacity:1!important';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  host.attachShadow({ mode: 'closed' }).append(canvas);
  const ctx = canvas.getContext('2d');

  let pieces = [], running = false, last = null;

  function add(piece) {
    pieces.push({ born: performance.now(), turn: random(0, 6.3), ...piece });
    if (pieces.length > MOST) pieces.shift();
    if (running) return;
    running = true;
    if (!host.isConnected) document.documentElement.append(host);
    host.showPopover();
    requestAnimationFrame(draw);
  }

  function draw() {
    const now = performance.now(), scale = devicePixelRatio;
    const width = Math.round(innerWidth * scale), height = Math.round(innerHeight * scale);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    pieces = pieces.filter((p) => now - p.born < p.life);
    if (!pieces.length || !host.isConnected) {
      pieces = [];
      running = false;
      if (host.matches(':popover-open')) host.hidePopover();
      return;
    }
    for (const p of pieces) {
      const age = (now - p.born) / p.life, fade = 1 - age;
      let size, alpha;
      if (p.bloom) {
        size = p.size * (0.4 + 0.6 * (1 - fade ** 3));
        alpha = 0.6 * Math.min(1, age * 8) * fade;
      } else {
        size = p.size * (0.45 + 0.55 * fade);
        alpha = Math.min(1, fade * 1.7) * (0.8 + 0.2 * Math.sin(now / 70 + p.twinkle));
      }
      const x = p.x + (p.dx ?? 0) * age, y = p.y + (p.dy ?? 0) * age;
      const cos = Math.cos(p.turn) * scale, sin = Math.sin(p.turn) * scale;
      ctx.setTransform(cos, sin, -sin, cos, x * scale, y * scale);
      ctx.globalAlpha = (alpha * settings.opacity) / 100;
      ctx.drawImage(p.image, -size / 2, -size / 2, size, size);
    }
    requestAnimationFrame(draw);
  }

  function sprinkle(x, y) {
    const { thickness, length } = settings, spread = thickness / 2;
    const sparkle = Math.random() < 0.22;
    add({
      image: pick(sparkle ? sprites.star : sprites.dust),
      x: x + random(-spread, spread), y: y + random(-spread, spread),
      dx: random(-8, 8), dy: random(4, 22), // drifts down like dust
      size: sparkle ? thickness * random(1, 2.2) : thickness * random(0.4, 1.1),
      turn: sparkle ? random(-0.3, 0.3) : 0, twinkle: random(0, 6.3), life: length * random(0.5, 1),
    });
  }

  function paint(x, y, size) {
    const spread = settings.thickness * 0.6;
    add({
      bloom: true, image: pick(sprites.bloom), x: x + random(-spread, spread), y: y + random(-spread, spread),
      size: settings.thickness * size * random(0.8, 1.2), life: settings.length * random(1.2, 1.8),
    });
  }

  // Calls back at even steps along the path, so fast and slow moves look alike.
  function along(path, x, y, step, place) {
    const gap = Math.hypot(x - path.x, y - path.y);
    for (let d = step - path.rest; d <= gap; d += step)
      place(path.x + ((x - path.x) * d) / gap, path.y + ((y - path.y) * d) / gap);
    return { x, y, rest: (path.rest + gap) % step };
  }

  function move(e) {
    if (!alive() || e.pointerType === 'touch') return;
    const { clientX: x, clientY: y } = e;
    if (scrolling()) { last = null; return; }
    const painting = Boolean(e.buttons & 1);
    if (last) {
      if (settings.stardust) last.dust = along(last.dust, x, y, 4, sprinkle);
      if (settings.blooms && painting) last.bloom = along(last.bloom, x, y, Math.max(8, settings.thickness * 1.3), (a, b) => paint(a, b, 5));
      else last.bloom = { x, y, rest: 0 };
    }
    last = { dust: { x, y, rest: last?.dust.rest ?? 0 }, bloom: { x, y, rest: last?.bloom.rest ?? 0 } };
  }

  function scroll() {
    const now = performance.now();
    if (!scrolling()) for (const p of pieces) p.life = Math.min(p.life, now - p.born + REST); // clear quickly
    scrolled = now;
  }

  function press(e) {
    if (alive() && settings.blooms && e.button === 0 && e.pointerType !== 'touch')
      for (let i = 0; i < 3; i++) paint(e.clientX, e.clientY, 7);
    point(e);
  }

  // ---- Pointer ---------------------------------------------------------

  const solid = (path) => ({ border, inside }) =>
    `<path d='${path}' fill='${inside}' stroke='${border}' stroke-width='2.2' stroke-linejoin='round'/>`;
  const lines = (path) => ({ border, inside }) =>
    `<g fill='none' stroke-linecap='round' stroke-linejoin='round'><path d='${path}' stroke='${border}' stroke-width='4.6'/><path d='${path}' stroke='${inside}' stroke-width='1.5'/></g>`;
  const shapes = { // drawing, then the x and y of its tip
    default: [solid('M4 3v19.5l4.9-4.6 3.2 7.5 3.7-1.6-3.2-7.3 6.8-.5z'), 4, 3],
    pointer: [solid('M10 5a2 2 0 0 1 4 0v7.3a1.9 1.9 0 0 1 3.7.4 1.9 1.9 0 0 1 3.6.8 1.8 1.8 0 0 1 3.5.8V19c0 5-3 8.5-7.4 8.5-3.6 0-5.7-1.6-7.4-4.6L6 17.6a2 2 0 0 1 3.3-2.2l.7.9z'), 12, 3],
    text: [lines('M12.5 6.5c1.8 0 2.9.5 3.5 1.6.6-1.1 1.7-1.6 3.5-1.6M16 8.1v15.8M12.5 25.5c1.8 0 2.9-.5 3.5-1.6.6 1.1 1.7 1.6 3.5 1.6'), 16, 16],
  };
  let cursors = {};
  const makeCursors = () => Object.fromEntries(Object.entries(shapes).map(([name, [shape, x, y]]) => {
    const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'>${shape(settings)}</svg>`;
    return [name, `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, ${name}`];
  }));

  // The arrow is inherited from the root. Styling containers one by one as the mouse
  // crosses them would make the browser restyle everything inside them each time.
  const sheet = new CSSStyleSheet();
  function dressRoot() {
    const others = document.adoptedStyleSheets.filter((s) => s !== sheet);
    const on = settings.enabled && settings.pointer;
    if (on) sheet.replaceSync(`html { cursor: ${cursors.default.replace(/default$/, 'auto')} }`);
    document.adoptedStyleSheets = on ? [...others, sheet] : others;
  }

  function cursorKind(el) {
    const { cursor, userSelect } = getComputedStyle(el);
    const inherited = cursor.startsWith('url("data:image/svg+xml') && cursor.endsWith(', auto');
    if (cursor !== 'auto' && !inherited) return cursor; // resize, grab, wait and so on stay as they are
    if (el.isContentEditable) return 'text';
    const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim());
    return hasText && userSelect !== 'none' ? 'text' : inherited ? null : 'default';
  }

  // Only the element under the mouse is styled, and it is put back afterwards.
  let dressed = null;
  function undress() {
    if (!dressed) return;
    const { el, value, priority, bare } = dressed;
    dressed = null;
    if (!el.style.cursor.includes('svg+xml')) return; // the page has set its own since
    el.style.setProperty('cursor', value, priority);
    if (bare && !el.getAttribute('style')) el.removeAttribute('style');
  }
  function dress(el) {
    undress();
    if (!alive() || !settings.pointer || !(el instanceof Element) || !el.style) return;
    const cursor = cursors[cursorKind(el)];
    if (!cursor) return;
    dressed = { el, value: el.style.getPropertyValue('cursor'), priority: el.style.getPropertyPriority('cursor'), bare: !el.hasAttribute('style') };
    el.style.setProperty('cursor', cursor, 'important');
  }

  // At most one element per frame, and none until a scroll has ended.
  let under = null, waiting = false;
  function point(e) {
    if (e.pointerType === 'touch') return;
    under = e.composedPath()[0];
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(settle);
  }
  function settle() {
    if (scrolling()) return setTimeout(settle, REST);
    waiting = false;
    if (under) dress(under);
    under = null;
  }

  // ---- Setup -----------------------------------------------------------

  const control = new AbortController();
  function alive() {
    // The id disappears when the extension is updated, disabled or removed.
    if (!chrome.runtime?.id) { control.abort(); undress(); pieces = []; document.adoptedStyleSheets = document.adoptedStyleSheets.filter((s) => s !== sheet); host.remove(); return false; }
    return Boolean(settings?.enabled);
  }
  const listen = (type, fn) => addEventListener(type, fn, { capture: true, passive: true, signal: control.signal });
  listen('pointermove', move);
  listen('pointerdown', press);
  listen('pointerup', point);
  listen('pointerover', point);
  listen('pointerout', (e) => { if (!e.relatedTarget) { under = null; undress(); last = null; } });
  listen('scroll', scroll);

  function apply(next) {
    if (String(next.colors) !== String(settings?.colors)) sprites = makeSprites(next.colors);
    settings = next;
    cursors = makeCursors();
    if (!settings.enabled) pieces = [];
    if (!settings.enabled || !settings.pointer) undress();
    dressRoot();
  }
  const load = () => chrome.storage.local.get(trailDefaults).then(apply);
  load();
  chrome.storage.onChanged.addListener(load);
})();
