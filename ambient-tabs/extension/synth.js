// Ambient sounds made in code. makeStem(name, sampleRate) returns [left, right] Float32Arrays that loop without a seam.
const SECONDS = { rain: 30, thunder: 60, brown: 20, wind: 40, ocean: 48, fire: 30, chimes: 45, tick: 2 };
export const SYNTH = Object.keys(SECONDS);

const rand = (a, b) => a + Math.random() * (b - a);
const white = () => Math.random() * 2 - 1;
function pink() { // Paul Kellet's filter
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  return () => {
    const w = white();
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    const p = b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362; b6 = w * 0.115926; return p * 0.11;
  };
}
function brown() { let b = 0; return () => (b = (b + 0.02 * white()) / 1.02) * 3.5; }
function lowpass(fc, sr) { const a = 1 - Math.exp((-2 * Math.PI * fc) / sr); let y = 0; return (x) => (y += a * (x - y)); }
function highpass(fc, sr) { const lp = lowpass(fc, sr); return (x) => x - lp(x); }
function svf(sr) { // filter whose cutoff can move every sample
  let low = 0, band = 0, last = -1, f = 0;
  return (x, fc, q) => { if (fc !== last) { last = fc; f = 2 * Math.sin((Math.PI * Math.min(fc, sr / 6)) / sr); } low += f * band; const high = x - low - q * band; band += f * high; return { low, band }; };
}
// Smooth random wobble between 0 and 1.
function wobble(sr, slow) {
  const parts = [0, 1, 2].map(() => ({ f: rand(0.5, 1.5) * slow, p: rand(0, 6.3) }));
  return (i) => 0.5 + parts.reduce((s, { f, p }) => s + Math.sin((2 * Math.PI * f * i) / sr + p), 0) / 6;
}
// A continuous sound n samples long: renders a little extra and blends it over the start so the loop point can't be heard.
function bed(n, sr, next) {
  const F = Math.round(sr * 0.5), a = new Float32Array(n + F);
  for (let i = 0; i < n + F; i++) a[i] = next(i % n);
  for (let i = 0; i < F; i++) { const x = i / F; a[i] = a[i] * Math.sin((x * Math.PI) / 2) + a[n + i] * Math.cos((x * Math.PI) / 2); }
  return a.slice(0, n);
}
// Short sounds are added with wrap-around, so one that crosses the end continues at the start.
const add = (ch, i, v) => { ch[i % ch.length] += v; };
function burst(out, sr, at, { amp, tau, pan = 0.5, freq = 0, glide = 1 }) {
  const start = Math.round(at * sr), len = Math.round(tau * 5 * sr);
  let w = (2 * Math.PI * freq) / sr, ph = 0;
  for (let k = 0; k < len; k++) {
    const v = amp * Math.exp(-k / (tau * sr)) * (freq ? Math.sin((ph += w)) : white());
    w *= glide;
    add(out[0], start + k, v * (1 - pan)); add(out[1], start + k, v * pan);
  }
}
function normalize(out, rms, peak) {
  let sum = 0, max = 0;
  for (const ch of out) for (const v of ch) { sum += v * v; max = Math.max(max, Math.abs(v)); }
  const k = Math.min(rms ? rms / Math.sqrt(sum / (out[0].length * 2)) : Infinity, peak / max);
  for (const ch of out) for (let i = 0; i < ch.length; i++) ch[i] *= k;
  return out;
}

const GEN = {
  brown(n, sr) { return normalize([0, 1].map(() => { const b = brown(), lp = lowpass(700, sr); return bed(n, sr, () => lp(b())); }), 0.1, 0.9); },

  rain(n, sr) {
    const swell = wobble(sr, 0.05);
    const out = [0, 1].map(() => { const p = pink(), b = brown(), hp = highpass(400, sr), lp = lowpass(5000, sr); return bed(n, sr, (i) => lp(hp(p())) * (0.75 + 0.4 * swell(i)) + 0.15 * b()); });
    const s = n / sr;
    for (let k = 0; k < 40 * s; k++) burst(out, sr, rand(0, s), { amp: 0.03 + 0.35 * Math.random() ** 3, tau: rand(0.001, 0.005), pan: Math.random() });
    for (let k = 0; k < 4 * s; k++) burst(out, sr, rand(0, s), { amp: rand(0.01, 0.05), tau: rand(0.008, 0.025), pan: Math.random(), freq: rand(1800, 4500), glide: 0.99997 });
    return normalize(out, 0.1, 0.9);
  },

  thunder(n, sr) {
    const out = [new Float32Array(n), new Float32Array(n)];
    for (const centre of [0.1, 0.45, 0.78]) {
      const start = Math.round((centre + rand(-0.05, 0.05)) * n), len = Math.round(rand(5, 9) * sr);
      const peaks = [0, rand(0.3, 1.2), rand(1, 2.5)].map((d) => ({ d: d * sr, a: rand(0.4, 1), tau: rand(0.8, 2) * sr }));
      out.forEach((ch, c) => {
        const b = brown(), lp1 = lowpass(rand(140, 220), sr), lp2 = lowpass(180, sr);
        for (let k = 0; k < len; k++) {
          const env = peaks.reduce((s, { d, a, tau }) => s + (k < d ? 0 : a * Math.min(1, (k - d) / (0.25 * sr)) * Math.exp(-(k - d) / tau)), 0);
          add(ch, start + k + c * 40, env * lp2(lp1(b())));
        }
      });
    }
    return normalize(out, 0, 0.7);
  },

  wind(n, sr) {
    const gust = wobble(sr, 0.06), tone = wobble(sr, 0.04);
    return normalize([0, 1].map((c) => {
      const p = pink(), f = svf(sr);
      let g = 0, fc = 0; // the slow controls only need updating every 64 samples
      return bed(n, sr, (i) => { if (i % 64 === 0) { const j = i + c * sr * 0.3; g = gust(j); fc = 220 + 600 * tone(j) * g; } return f(p(), fc, 0.7).band * (0.25 + g); });
    }), 0.1, 0.9);
  },

  ocean(n, sr) {
    const env = new Float32Array(n); // one swell-and-crash per wave, placed around the loop
    for (let t = 0; t < n; t += Math.round(rand(7, 11) * sr)) {
      const rise = rand(2.5, 4) * sr, a = rand(0.6, 1);
      for (let k = 0; k < rise + 8 * sr; k++) add(env, t + k, a * (k < rise ? Math.sin((Math.PI / 2) * (k / rise)) ** 2 : Math.exp(-(k - rise) / (2.2 * sr))));
    }
    return normalize([0, 1].map((c) => {
      const b = brown(), p = pink(), f = svf(sr), hp = highpass(2500, sr);
      let e = 0, fc = 0;
      return bed(n, sr, (i) => { if (i % 64 === 0) { e = Math.min(1.5, env[(i + c * 2000) % n]); fc = 200 + 1800 * e; } return f(0.6 * b() + 0.4 * p(), fc, 1).low * (0.15 + e) + 0.08 * e * e * hp(white()); });
    }), 0.1, 0.9);
  },

  fire(n, sr) {
    const flicker = wobble(sr, 0.3);
    const out = [0, 1].map(() => { const b = brown(), lp = lowpass(250, sr), hp = highpass(3000, sr); return bed(n, sr, (i) => 0.35 * lp(b()) * (0.6 + 0.6 * flicker(i)) + 0.01 * hp(white())); });
    const s = n / sr;
    for (let k = 0; k < 3 * s; k++) { // crackles come in little clusters
      const at = rand(0, s), pan = Math.random();
      for (let j = Math.floor(rand(1, 7)); j > 0; j--) burst(out, sr, at + rand(0, 0.06), { amp: 0.05 + 0.6 * Math.random() ** 2, tau: rand(0.0003, 0.0012), pan: Math.min(1, Math.max(0, pan + rand(-0.1, 0.1))) });
    }
    for (let k = 0; k < 0.3 * s; k++) burst(out, sr, rand(0, s), { amp: rand(0.2, 0.4), tau: 0.012, pan: Math.random(), freq: rand(150, 400) });
    return normalize(out, 0.08, 0.9);
  },

  chimes(n, sr) {
    const out = [new Float32Array(n), new Float32Array(n)];
    const notes = [1046.5, 1174.7, 1318.5, 1568, 1760, 2093]; // C major pentatonic
    const s = n / sr;
    for (let t = rand(0, 2); t < s; t += rand(2.5, 7)) {
      for (let j = Math.floor(rand(2, 6)), at = t; j > 0; j--, at += rand(0.12, 0.6)) {
        const i = Math.floor(Math.random() * notes.length), pan = 0.2 + (0.6 * i) / notes.length, amp = rand(0.3, 1);
        [[1, 1, 3], [2.76, 0.5, 1.2], [5.4, 0.25, 0.6], [8.93, 0.12, 0.3]].forEach(([m, a, tau]) => burst(out, sr, at, { amp: amp * a, tau: tau * rand(0.8, 1.2) * 0.6, pan, freq: notes[i] * m }));
      }
    }
    return normalize(out, 0, 0.5);
  },

  tick(n, sr) {
    const out = [new Float32Array(n), new Float32Array(n)];
    [[0, 3200], [1, 2600]].forEach(([at, f]) => {
      burst(out, sr, at, { amp: 0.5, tau: 0.0006 });
      burst(out, sr, at, { amp: 1, tau: 0.006, freq: f });
      burst(out, sr, at, { amp: 0.6, tau: 0.01, freq: 900 });
    });
    return normalize(out, 0, 0.6);
  },
};

export function makeStem(name, sr) { return GEN[name](Math.round(SECONDS[name] * sr), sr); }
