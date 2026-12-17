// Typing sounds, made on the fly with Web Audio (no sound files). Each press varies a little, like a real keyboard.
export const SOUNDS = { smooth: 'Smooth (Wooting 80HE style)', clicky: 'Clicky keyboard', soft: 'Soft tap', bubble: 'Bubble pop' };

let ctx = null, noise = null, last = 0;
function setup() {
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state === 'suspended') ctx.resume();
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.2, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return ctx;
}
const env = (g, t, peak, attack, decay) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay); };
function burst(t, out, { type, freq, q = 1, peak, attack = 0.001, decay }) {
  const src = ctx.createBufferSource(); src.buffer = noise; src.playbackRate.value = 0.9 + Math.random() * 0.2;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); env(g, t, peak, attack, decay);
  src.connect(f).connect(g).connect(out); src.start(t, Math.random() * 0.1); src.stop(t + attack + decay + 0.02);
}
function tone(t, out, { from, to = from, peak, attack = 0.002, decay, wave = 'sine' }) {
  const o = ctx.createOscillator(); o.type = wave;
  o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
  const g = ctx.createGain(); env(g, t, peak, attack, decay);
  o.connect(g).connect(out); o.start(t); o.stop(t + attack + decay + 0.02);
}

// big: space, Enter and Backspace sound a bit deeper, like the bigger keys on a keyboard.
export function playKey(kind, volume = 0.5, big = false) {
  if (!SOUNDS[kind] || volume <= 0) return;
  const now = performance.now();
  if (now - last < 18) return; // held-down keys repeat fast; don't stack sounds
  last = now;
  try { setup(); } catch { return; }
  const t = ctx.currentTime, v = 0.9 + Math.random() * 0.2, low = big ? 0.75 : 1;
  const out = ctx.createGain(); out.gain.value = volume; out.connect(ctx.destination);
  if (kind === 'smooth') { // magnetic switch: no click, a short rounded "thock"
    tone(t, out, { from: 210 * v * low, to: 120 * low, peak: 0.35, attack: 0.003, decay: 0.05 });
    burst(t, out, { type: 'lowpass', freq: 1400 * v * low, peak: 0.18, attack: 0.002, decay: 0.03 });
  } else if (kind === 'clicky') { // sharp click, then the key bottoming out
    burst(t, out, { type: 'highpass', freq: 3500 * v, peak: 0.45, decay: 0.012 });
    tone(t, out, { from: 2600 * v, to: 1800, peak: 0.08, decay: 0.015, wave: 'square' });
    burst(t + 0.018, out, { type: 'bandpass', freq: 900 * low, q: 1.5, peak: 0.25, decay: 0.03 });
  } else if (kind === 'soft') {
    burst(t, out, { type: 'lowpass', freq: 700 * v * low, peak: 0.22, attack: 0.004, decay: 0.035 });
  } else if (kind === 'bubble') {
    tone(t, out, { from: 380 * v * low, to: 950 * v * low, peak: 0.25, attack: 0.004, decay: 0.07 });
  }
  setTimeout(() => out.disconnect(), 300);
}
