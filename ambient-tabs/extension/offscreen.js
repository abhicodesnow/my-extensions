// The audio engine. Every sound has its own volume; switching soundscapes just glides each volume to its new level.
import { makeStem, SYNTH } from './synth.js';
import { FOLDERS } from './presets.js';

const FADE = 2; // seconds
const NIGHT = { cafe: 'rain', chimes: 'fire' }; // after 9 PM
const ctx = new AudioContext();
const duck = ctx.createGain(), master = ctx.createGain();
master.connect(duck).connect(ctx.destination);
const nodes = new Map();
let state, files = {}, lastDuck, duckTimer;

function ramp(param, value, secs) {
  const t = ctx.currentTime;
  param.cancelScheduledValues(t); param.setValueAtTime(param.value, t); param.linearRampToValueAtTime(value, t + secs);
}

function synthNode(name, gain) {
  let src, buffer;
  return {
    on() {
      if (src) return;
      if (!buffer) { const [l, r] = makeStem(name, ctx.sampleRate); buffer = ctx.createBuffer(2, l.length, ctx.sampleRate); buffer.copyToChannel(l, 0); buffer.copyToChannel(r, 1); }
      src = new AudioBufferSourceNode(ctx, { buffer, loop: true });
      src.connect(gain); src.start(0, Math.random() * buffer.duration);
    },
    off() { src?.stop(); src = null; },
  };
}

// Plays the files in a folder in shuffled order, keeping its place while faded out.
function folderNode(folder, gain) {
  const el = new Audio(), src = ctx.createMediaElementSource(el);
  // Coffee-shop chatter is muffled, so words don't pull you in.
  if (folder === FOLDERS.cafe) src.connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1800 })).connect(gain);
  else src.connect(gain);
  let order = [], i = 0, fails = 0, playing = false;
  const next = () => {
    const list = files[folder] || [];
    if (!list.length) return;
    if (i >= order.length) { order = [...list].sort(() => Math.random() - 0.5); i = 0; }
    el.loop = list.length === 1;
    el.src = `${folder}/${encodeURIComponent(order[i++])}`;
    if (playing) el.play().catch(() => {});
  };
  el.onended = next;
  el.onerror = () => ++fails < 5 && next(); // a missing or broken file: try the next one
  el.onplaying = () => (fails = 0);
  return {
    on() { playing = true; if (!el.getAttribute('src')) next(); el.play().catch(() => {}); },
    off() { playing = false; el.pause(); },
    now: () => (playing && el.getAttribute('src') ? decodeURIComponent(el.getAttribute('src').split('/').pop()) : ''),
  };
}

function node(key) {
  if (!nodes.has(key)) {
    const gain = new GainNode(ctx, { gain: 0 });
    gain.connect(master);
    nodes.set(key, { ...(SYNTH.includes(key) ? synthNode(key, gain) : folderNode(key, gain)), gain });
  }
  return nodes.get(key);
}

function fade(n, target) {
  ramp(n.gain.gain, target, FADE);
  clearTimeout(n.offTimer);
  if (target > 0) n.on();
  else n.offTimer = setTimeout(() => n.off(), FADE * 1000 + 300);
}

const isNight = () => { const h = new Date().getHours(); return h >= 21 || h < 6; };
function targets(s, files, night, now = Date.now()) {
  const want = {};
  for (const [stem, v] of Object.entries(s.mix)) {
    if (!v) continue;
    let key = (night && NIGHT[stem]) || stem;
    if (key === 'music') key = night && files['music/night']?.length ? 'music/night' : `music/${s.playlist}`;
    key = FOLDERS[key] || key;
    want[key] = Math.max(want[key] || 0, (v / 100) ** 2);
  }
  // Clock tick: after 10 minutes it slowly rises to 3x by minute 20.
  if (want.tick && s.since) want.tick *= 1 + 2 * Math.min(1, Math.max(0, (now - s.since - 10 * 60e3) / (10 * 60e3)));
  return want;
}

function render() {
  if (!state) return;
  const want = targets(state, files, state.night && isNight());
  for (const key of new Set([...nodes.keys(), ...Object.keys(want)])) fade(node(key), want[key] || 0);
  ramp(master.gain, state.muted ? 0 : (state.volume / 100) ** 2, 0.3);
  if (state.duck !== lastDuck) {
    clearTimeout(duckTimer);
    if (lastDuck === undefined) duck.gain.value = state.duck ? 0 : 1;
    else if (state.duck) ramp(duck.gain, 0, 1);
    else duckTimer = setTimeout(() => ramp(duck.gain, 1, 2), 3000); // wait a moment in case the video just paused briefly
    lastDuck = state.duck;
  }
}

async function receive(s) {
  // Re-read the file list each time, so newly added files show up without reloading the extension.
  files = await fetch('files.json').then((r) => r.json()).catch(() => ({}));
  state = s;
  ctx.resume();
  render();
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg.to !== 'offscreen') return;
  if (msg.state) receive(msg.state);
  if (msg.now) reply([...nodes.values()].map((n) => n.now?.()).filter(Boolean));
});
chrome.runtime.sendMessage({ to: 'background' }).then(receive);
setInterval(render, 20e3); // the rising clock tick and the 9 PM switch

// For the tests.
let meter;
globalThis.debug = () => {
  if (!meter) duck.connect((meter = new AnalyserNode(ctx, { fftSize: 8192 })));
  const wave = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(wave);
  return { level: Math.sqrt(wave.reduce((s, v) => s + v * v, 0) / wave.length), ctx: ctx.state, duck: duck.gain.value, master: master.gain.value, levels: Object.fromEntries([...nodes].map(([k, n]) => [k, +n.gain.gain.value.toFixed(3)])) };
};
