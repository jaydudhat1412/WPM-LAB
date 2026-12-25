/* Sound effects synthesized in the browser via Web Audio API. */

import { Settings } from './storage.js?v=16';

export const Sound = (() => {
  let ctx = null;
  function ensure() {
    if (!Settings.get('sound')) return null;
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
      }
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { return null; }
    return ctx;
  }
  function tone(freq, dur, type, vol, delay, slideTo) {
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }
  return {
    prime() { ensure(); },
    error() {
      if (!Settings.get('sound')) return;
      tone(220, 0.08, 'sawtooth', 0.14, 0, 140);
      tone(150, 0.10, 'square', 0.09, 0.015, 95);
    },
    key(ok) {
      if (!Settings.get('sound')) return;
      if (ok) tone(620 + Math.random() * 120, 0.035, 'triangle', 0.05);
      else this.error();
    },
    beep() { tone(440, 0.12, 'sine', 0.12); },
    go() { tone(880, 0.28, 'sine', 0.14); },
    finish() { tone(523, 0.14, 'sine', 0.12); tone(659, 0.14, 'sine', 0.12, 0.12); tone(784, 0.26, 'sine', 0.12, 0.24); },
    pb() { [523, 659, 784, 1047].forEach((f, i) => { tone(f, 0.18, 'triangle', 0.13, i * 0.1); }); },
  };
})();
