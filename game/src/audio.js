// audio.js — tiny WebAudio synth: no audio files, every sound is a
// few oscillators. Footsteps tick, gems chime up a pentatonic ladder,
// keys and gates clunk, a warden hit thuds, and finishing a chart
// plays a short fanfare. The context only starts after the player's
// first input, as browsers require.

let ctx = null;
let muted = false;
let gemLadder = 0;

export function unlockAudio() {
  if (ctx) {
    if (ctx.state === "suspended") ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) ctx = new AC();
}

export function toggleMute() {
  muted = !muted;
  return muted;
}
export const isMuted = () => muted;

function tone(freq, { type = "sine", dur = 0.15, gain = 0.12, slide = 0, delay = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  step() {
    tone(180 + Math.random() * 40, { type: "triangle", dur: 0.05, gain: 0.025 });
  },
  bump() {
    tone(90, { type: "square", dur: 0.07, gain: 0.04, slide: -30 });
  },
  gem() {
    const scale = [523.25, 587.33, 659.25, 783.99, 880, 1046.5];
    tone(scale[gemLadder++ % scale.length], { dur: 0.18, gain: 0.1 });
    tone(scale[gemLadder % scale.length] * 2, { dur: 0.12, gain: 0.04, delay: 0.03 });
  },
  key() {
    tone(1318.5, { type: "triangle", dur: 0.12, gain: 0.1 });
    tone(1760, { type: "triangle", dur: 0.2, gain: 0.1, delay: 0.08 });
  },
  gate() {
    tone(140, { type: "sawtooth", dur: 0.35, gain: 0.07, slide: 160 });
    tone(392, { type: "triangle", dur: 0.25, gain: 0.09, delay: 0.18 });
  },
  seal() {
    [392, 523.25, 659.25].forEach((f, i) =>
      tone(f, { type: "triangle", dur: 0.3, gain: 0.1, delay: i * 0.1 }));
  },
  powerup() {
    [659.25, 880, 1174.7].forEach((f, i) =>
      tone(f, { dur: 0.16, gain: 0.09, delay: i * 0.06 }));
  },
  portal() {
    tone(300, { type: "sine", dur: 0.4, gain: 0.1, slide: 900 });
  },
  trap() {
    tone(220, { type: "square", dur: 0.16, gain: 0.08, slide: -140 });
  },
  hit() {
    tone(110, { type: "sawtooth", dur: 0.35, gain: 0.14, slide: -60 });
    tone(55, { type: "sine", dur: 0.4, gain: 0.16 });
  },
  shieldBreak() {
    tone(1567, { type: "square", dur: 0.2, gain: 0.06, slide: -700 });
  },
  locked() {
    tone(196, { type: "square", dur: 0.1, gain: 0.06 });
    tone(185, { type: "square", dur: 0.14, gain: 0.06, delay: 0.1 });
  },
  win() {
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) =>
      tone(f, { type: "triangle", dur: 0.42, gain: 0.11, delay: i * 0.11 }));
    tone(261.63, { type: "sine", dur: 0.9, gain: 0.08, delay: 0.1 });
  },
  lose() {
    [392, 329.63, 261.63, 196].forEach((f, i) =>
      tone(f, { type: "triangle", dur: 0.4, gain: 0.1, delay: i * 0.16 }));
  },
  click() {
    tone(740, { type: "triangle", dur: 0.06, gain: 0.05 });
  },
};
