// Synthesised WebAudio SFX — no audio files. One short layered one-shot per
// action, pitch jittered +-5% so repeats do not grate. Audio only starts
// after the first user gesture; the game reads fine muted.
export class Sfx {
  constructor() { this.ctx = null; this.muted = false; this.engine = null; }
  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }
  tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    const jitter = 0.95 + Math.random() * 0.1;
    o.type = type; o.frequency.setValueAtTime(freq * jitter, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo * jitter), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g); g.connect(this.master); o.start(t0); o.stop(t0 + dur + 0.02);
  }
  noise(dur, vol = 0.2, freq = 900, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay, len = Math.max(1, (dur * this.ctx.sampleRate) | 0);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t0);
  }
  pickup() { this.tone(880, 0.1, 'triangle', 0.22); this.tone(1318, 0.14, 'triangle', 0.22, null, 0.07); this.tone(1760, 0.2, 'sine', 0.18, null, 0.14); }
  boost() { this.noise(0.45, 0.3, 1400); this.tone(220, 0.45, 'sawtooth', 0.1, 880); }
  shield() { this.tone(523, 0.25, 'sine', 0.2, 784); this.tone(1046, 0.3, 'sine', 0.12, null, 0.08); }
  slick() { this.tone(600, 0.18, 'square', 0.1, 180); this.noise(0.15, 0.12, 500); }
  spin() { this.tone(900, 0.5, 'sawtooth', 0.14, 140); this.noise(0.4, 0.16, 2000); }
  bump() { this.tone(90, 0.16, 'sine', 0.4, 45); this.noise(0.08, 0.2, 300); }
  driftTick() { this.noise(0.07, 0.05, 2600); }
  beep(final) { this.tone(final ? 1046 : 587, final ? 0.5 : 0.22, 'square', 0.16); }
  lap() { this.tone(784, 0.12, 'triangle', 0.2); this.tone(1046, 0.2, 'triangle', 0.2, null, 0.1); }
  fanfare() { [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.24, null, i * 0.16)); this.noise(0.8, 0.08, 3000, 0.2); }
  engineStart() {
    if (!this.ctx || this.engine) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = 70; f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0;
    o.connect(f); f.connect(g); g.connect(this.master); o.start();
    this.engine = { o, g, f };
  }
  engineSet(speed01, racing) {
    if (!this.engine) return;
    const t = this.ctx.currentTime;
    this.engine.o.frequency.setTargetAtTime(65 + speed01 * 165, t, 0.06);
    this.engine.f.frequency.setTargetAtTime(380 + speed01 * 900, t, 0.06);
    this.engine.g.gain.setTargetAtTime(this.muted || !racing ? 0 : 0.028 + speed01 * 0.035, t, 0.09);
  }
}
