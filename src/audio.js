// Fully procedural audio: no sound files needed.
// Music has two layers that crossfade with "tension":
//   calm  -> warm pads + playful plucks
//   tense -> low drone, heartbeat, dissonant strings, pulsing bass

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const CHORDS = [
  [45, 52, 57, 60], // Am
  [41, 48, 53, 57], // F
  [48, 55, 60, 64], // C
  [43, 50, 55, 59], // G
];

// Per-mission moods: chord progression, pluck voice, tempo offset and how much arpeggio there is.
const MOODS = {
  default: { chords: CHORDS, pluck: 'triangle', bpm: 0, arp: 0, plucks: 0.5 },
  playful: { chords: [[48, 55, 60, 64], [43, 50, 55, 59], [45, 52, 57, 60], [41, 48, 53, 57]], pluck: 'square', bpm: 10, arp: 0, plucks: 0.75 },
  chill: { chords: [[48, 55, 59, 64], [45, 52, 55, 60], [41, 48, 52, 57], [43, 50, 55, 59]], pluck: 'sine', bpm: -12, arp: 0, plucks: 0.35 },
  serious: { chords: [[38, 45, 50, 53], [34, 41, 46, 50], [41, 48, 53, 57], [36, 43, 48, 52]], pluck: 'triangle', bpm: -4, arp: 0, plucks: 0.2 },
  epic: { chords: [[40, 47, 52, 55], [36, 43, 48, 52], [43, 50, 55, 59], [38, 45, 50, 54]], pluck: 'sawtooth', bpm: 8, arp: 1, plucks: 0.3 },
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.volume = 0.6;
    this.muted = false;
    this.tension = 0;
    this.targetTension = 0;
    this.beat = 0;
    this.nextTime = 0;
    this.mood = MOODS.default;
  }

  setMood(name) { this.mood = MOODS[name] || MOODS.default; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)());
    this.master = ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(ctx.destination);

    // Cheap reverb from generated noise
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this._impulse(3.4, 2.4);
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    this.music = ctx.createGain();
    this.music.gain.value = 0.7;
    this.music.connect(this.master);
    this.music.connect(this.reverb);
    this.reverb.connect(wet);
    wet.connect(this.master);

    this.calm = ctx.createGain();
    this.calm.connect(this.music);
    this.tense = ctx.createGain();
    this.tense.gain.value = 0;
    this.tense.connect(this.music);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = 0.9;
    this.sfx.connect(this.master);

    // Shared noise buffer
    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // Continuous thruster rumble
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    this.thrustGain = ctx.createGain();
    this.thrustGain.gain.value = 0;
    src.connect(lp); lp.connect(this.thrustGain); this.thrustGain.connect(this.sfx);
    src.start();
    this.thrustFilter = lp;

    this.nextTime = ctx.currentTime + 0.2;
    this.timer = setInterval(() => this._tick(), 100);
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : v, this.ctx.currentTime, 0.05);
  }
  toggleMute() {
    this.muted = !this.muted;
    this.setVolume(this.volume);
    return this.muted;
  }
  setTension(t) { this.targetTension = Math.max(0, Math.min(1, t)); }

  // ---------- scheduling ----------
  _tick() {
    const ctx = this.ctx;
    this.tension += (this.targetTension - this.tension) * 0.12;
    const t = this.tension;
    this.calm.gain.setTargetAtTime(1 - t * 0.9, ctx.currentTime, 0.6);
    this.tense.gain.setTargetAtTime(Math.min(1, t * 1.25), ctx.currentTime, 0.6);
    while (this.nextTime < ctx.currentTime + 0.35) {
      this._beat(this.beat, this.nextTime);
      const bpm = 72 + this.mood.bpm + this.tension * 56;
      this.nextTime += 60 / bpm;
      this.beat++;
    }
  }

  _beat(i, t) {
    const bpm = 72 + this.mood.bpm + this.tension * 56;
    const beat = 60 / bpm;
    const chord = this.mood.chords[Math.floor(i / 8) % 4];

    if (i % 8 === 0) {
      const dur = beat * 8.5;
      // Calm pad
      for (const m of chord) {
        this._tone({ type: 'sawtooth', f: mtof(m), t, dur, gain: 0.035, attack: 1.8, release: 2.5, lp: 900, detune: -7, dest: this.calm });
        this._tone({ type: 'sawtooth', f: mtof(m), t, dur, gain: 0.035, attack: 1.8, release: 2.5, lp: 900, detune: 7, dest: this.calm });
      }
      // Tense drone + dissonant strings
      this._tone({ type: 'sawtooth', f: mtof(chord[0] - 12), t, dur, gain: 0.09, attack: 1.2, release: 2, lp: 260, dest: this.tense });
      this._tone({ type: 'sine', f: mtof(chord[0] - 24), t, dur, gain: 0.16, attack: 0.8, release: 2, dest: this.tense });
      const trem = this._tone({ type: 'sawtooth', f: mtof(chord[0] + 24), t, dur, gain: 0.018, attack: 2, release: 2, lp: 2400, dest: this.tense });
      this._tone({ type: 'sawtooth', f: mtof(chord[0] + 25), t, dur, gain: 0.014, attack: 2.5, release: 2, lp: 2200, dest: this.tense });
      void trem;
    }

    // Playful plucks (calm layer only really audible when tension is low)
    for (const sub of [0, 0.5]) {
      if (Math.random() < this.mood.plucks) {
        const note = chord[Math.floor(Math.random() * chord.length)] + 12 * (1 + Math.floor(Math.random() * 2));
        this._tone({ type: this.mood.pluck, f: mtof(note), t: t + sub * beat, dur: 0.5, gain: 0.07, attack: 0.005, release: 0.4, dest: this.calm });
      }
    }

    // Epic mood: driving eighth-note arpeggio on the tense layer
    if (this.mood.arp && this.tension > 0.35) {
      for (let s = 0; s < 4; s++) {
        const n = chord[(s + i) % chord.length] + 12;
        this._tone({ type: 'sawtooth', f: mtof(n), t: t + (s * beat) / 4, dur: beat / 4.5, gain: 0.03, attack: 0.004, release: 0.08, lp: 1800, dest: this.tense });
      }
    }

    // Heartbeat: lub-dub
    this._thump(t, 0.5);
    this._thump(t + beat * 0.3, 0.3);

    // Urgent pulsing bass at high tension
    if (this.tension > 0.6) {
      for (let s = 0; s < 4; s++) {
        this._tone({ type: 'square', f: mtof(chord[0] - 12), t: t + (s * beat) / 4, dur: beat / 5, gain: 0.04, attack: 0.005, release: 0.05, lp: 500, dest: this.tense });
      }
    }
  }

  _thump(t, vol) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(70, t);
    o.frequency.exponentialRampToValueAtTime(32, t + 0.18);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol * 0.5, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    o.connect(g); g.connect(this.tense);
    o.start(t); o.stop(t + 0.3);
  }

  _tone({ type = 'sine', f, t, dur, gain = 0.1, attack = 0.01, release = 0.2, lp = 0, detune = 0, dest }) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    let node = o;
    if (lp) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.value = lp;
      o.connect(filt);
      node = filt;
    }
    node.connect(g);
    g.connect(dest || this.master);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.setValueAtTime(gain, t + Math.max(attack, dur - release));
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.05);
    o.start(t);
    o.stop(t + dur + 0.1);
    return o;
  }

  _impulse(seconds, decay) {
    const ctx = this.ctx;
    const len = ctx.sampleRate * seconds;
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  _noiseBurst(dur, from, to, gain) {
    const ctx = this.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.sfx);
    src.start(t, Math.random());
    src.stop(t + dur + 0.05);
  }

  // ---------- sound effects ----------
  setThrust(level) {
    if (!this.ctx) return;
    this.thrustGain.gain.setTargetAtTime(level * 0.35, this.ctx.currentTime, 0.08);
    this.thrustFilter.frequency.setTargetAtTime(260 + level * 700, this.ctx.currentTime, 0.1);
  }
  laser() {
    if (!this.ctx) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(1000, t);
    o.frequency.exponentialRampToValueAtTime(180, t + 0.13);
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    o.connect(g); g.connect(this.sfx);
    o.start(t); o.stop(t + 0.16);
  }
  explosion(size = 1) {
    if (!this.ctx) return;
    this._noiseBurst(0.5 + size * 0.5, 1800, 70, 0.5 * Math.min(1.4, size));
  }
  impact(amount = 10) {
    if (!this.ctx) return;
    this._noiseBurst(0.3, 700, 60, Math.min(0.8, 0.25 + amount / 40));
  }
  pickup() { this._chime([76, 83]); }
  complete() { this._chime([72, 76, 79, 84], 0.12); }
  fail() { this._chime([67, 63, 58, 51], 0.22, 'sawtooth'); }
  warn() { this._chime([81, 81], 0.14, 'square', 0.04); }
  radio() { this._chime([88, 91], 0.05, 'square', 0.025); }
  _chime(notes, gap = 0.1, type = 'triangle', gain = 0.12) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    notes.forEach((n, i) => this._tone({ type, f: mtof(n), t: t + i * gap, dur: 0.35, gain, attack: 0.005, release: 0.3, dest: this.sfx }));
  }
}
