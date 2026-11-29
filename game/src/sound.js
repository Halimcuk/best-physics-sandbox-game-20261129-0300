// Tiny synthesised sounds through WebAudio: no audio files, nothing fetched.
// Everything is a short oscillator blip, started on a user gesture so the
// browser's autoplay rules are satisfied. Sounds are best-effort: if audio is
// unavailable the game plays silently.

let context = null;
let lastThud = 0;

function ensureContext() {
  if (context) return context;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    context = new AudioContext();
  } catch {
    return null;
  }
  return context;
}

function tone(freq, duration, type, volume, when) {
  const ctx = ensureContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  const start = ctx.currentTime + (when || 0);
  const oscillator = ctx.createOscillator();
  const gain = ctx.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  oscillator.connect(gain);
  gain.connect(ctx.destination);
  oscillator.start(start);
  oscillator.stop(start + duration + 0.02);
}

export function playClick() {
  tone(620, 0.07, 'square', 0.08);
}

export function playPlace() {
  tone(220, 0.09, 'triangle', 0.16);
  tone(330, 0.08, 'triangle', 0.1, 0.04);
}

export function playThud(strength) {
  const now = performance.now();
  if (now - lastThud < 70) return;
  lastThud = now;
  tone(90 + strength * 60, 0.12, 'sine', 0.12 + strength * 0.2);
}

export function playStar() {
  tone(880, 0.12, 'sine', 0.16);
  tone(1174, 0.14, 'sine', 0.16, 0.09);
  tone(1568, 0.22, 'sine', 0.18, 0.18);
}

export function playGoal() {
  const notes = [523, 659, 784, 1047];
  notes.forEach((freq, i) => tone(freq, 0.22, 'triangle', 0.16, i * 0.12));
}

export function playErase() {
  tone(180, 0.1, 'sawtooth', 0.08);
}
