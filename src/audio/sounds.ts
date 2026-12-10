/**
 * Sounds, all made in code with the Web Audio API (no sound files).
 *
 * Where it came from: the set-up, the lapping waves, the breeze, the gulls,
 * the splash made of grains of filtered noise and the rising chime are from
 * Sandcastle Cays (`src/audio/audio.ts`). New here: the cast, the plop of a
 * bite, the reel's ratchet, the singing of a tight line, the line parting.
 *
 * Browsers only allow sound after a tap, click or key press, so `start()` is
 * called from the first one.
 */

export class Sounds {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private brown!: AudioBuffer;
  private waveGain!: GainNode;
  private waveFilter!: BiquadFilterNode;
  private singGain!: GainNode;
  private sing!: OscillatorNode;
  private nextGull = 6;
  private nextClick = 0;
  private clock = 0;
  /** 1 by the sea, less on the river and the lake: how loud the waves are, and whether gulls call. */
  private open = 1;
  enabled = true;

  /** Call from a tap, click or key press. Safe to call again. */
  start(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    let ctx: AudioContext;
    try {
      ctx = new AC();
    } catch {
      return; // no sound here: the game plays without it
    }
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.enabled ? 0.8 : 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    this.master.connect(comp).connect(ctx.destination);

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = this.brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      b[i] = last * 3.5;
    }

    // lapping water: brown noise through a filter that opens as each wave washes in
    this.waveFilter = ctx.createBiquadFilter();
    this.waveFilter.type = 'lowpass';
    this.waveFilter.frequency.value = 500;
    this.waveGain = ctx.createGain();
    this.waveGain.gain.value = 0.08;
    this.loop(this.brown).connect(this.waveFilter).connect(this.waveGain).connect(this.master);

    // a breeze that comes and goes
    const wind = ctx.createBiquadFilter();
    wind.type = 'bandpass';
    wind.frequency.value = 700;
    wind.Q.value = 0.5;
    const windGain = ctx.createGain();
    windGain.gain.value = 0.016;
    this.loop(this.noise).connect(wind).connect(windGain).connect(this.master);
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoAmt = ctx.createGain();
    lfoAmt.gain.value = 0.01;
    lfo.connect(lfoAmt).connect(windGain.gain);
    lfo.start();

    // a tight line sings: a thin tone whose pitch and loudness follow the strain
    this.sing = ctx.createOscillator();
    this.sing.type = 'triangle';
    this.sing.frequency.value = 420;
    this.singGain = ctx.createGain();
    this.singGain.gain.value = 0;
    this.sing.connect(this.singGain).connect(this.master);
    this.sing.start();
  }

  private loop(buf: AudioBuffer): AudioBufferSourceNode {
    const src = this.ctx!.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    src.start(0, Math.random() * buf.duration);
    return src;
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    if (this.ctx) this.master.gain.setTargetAtTime(on ? 0.8 : 0, this.ctx.currentTime, 0.05);
  }

  /** 1 for the open sea and the river mouth, about 0.5 for the river, 0.25 for the still lake. */
  setPlace(open: number): void {
    this.open = open;
  }

  private get live(): AudioContext | null {
    return this.ctx && this.enabled ? this.ctx : null;
  }

  /** One short burst of filtered noise. */
  private grain(freq: number, q: number, amp: number, dur: number, when = 0): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random() * 1.5, dur + 0.05);
  }

  /** A tone that slides from one pitch to another and dies away. */
  private tone(type: OscillatorType, from: number, to: number, amp: number, dur: number, when = 0): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  /** Something hits or breaks the water. `size` 0..2. */
  splash(size: number): void {
    if (!this.live) return;
    const n = 3 + Math.round(size * 6);
    for (let i = 0; i < n; i++) this.grain(400 + Math.random() * 1800, 0.6, 0.05 + size * 0.07, 0.15 + size * 0.3, i * 0.02);
  }

  /** The rod swishes and the line runs out. `power` 0..1. */
  cast(power: number): void {
    if (!this.live) return;
    for (let i = 0; i < 8; i++) this.grain(900 + i * 420, 1.4, 0.05 + 0.05 * power, 0.07, i * 0.022);
    for (let i = 0; i < 10; i++) this.grain(3600, 5, 0.03, 0.02, 0.2 + i * (0.03 + 0.012 * i));
  }

  /** The float goes under. */
  bite(): void {
    if (!this.live) return;
    this.tone('sine', 520, 180, 0.16, 0.16);
    this.splash(0.4);
  }

  /** The hook is set. */
  strike(): void {
    if (!this.live) return;
    this.grain(1500, 2, 0.14, 0.06);
    this.tone('triangle', 300, 620, 0.07, 0.12);
  }

  /** The fish tears off: the reel screams for a moment. */
  run(): void {
    if (!this.live) return;
    for (let i = 0; i < 14; i++) this.grain(2900 + Math.random() * 500, 6, 0.07, 0.018, i * 0.028);
  }

  /** The line parts. */
  snap(): void {
    if (!this.live) return;
    this.grain(4200, 1, 0.3, 0.05);
    this.tone('sawtooth', 900, 120, 0.09, 0.22);
  }

  /** A fish on the card: three rising notes for something new, one for another of the same. */
  chime(isNew: boolean): void {
    const ctx = this.live;
    if (!ctx) return;
    const notes = isNew ? [784, 988, 1319] : [1047];
    notes.forEach((freq, i) => {
      const t = ctx.currentTime + i * 0.09;
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(isNew ? 0.06 : 0.04, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (isNew ? 0.9 : 0.35));
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + 1);
    });
  }

  /** A button. */
  click(): void {
    if (!this.live) return;
    this.grain(2400, 3, 0.1, 0.025);
  }

  private gull(): void {
    const ctx = this.ctx!;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    pan.connect(this.master);
    const calls = 2 + Math.floor(Math.random() * 3);
    for (let c = 0; c < calls; c++) {
      const t = ctx.currentTime + c * 0.32 + Math.random() * 0.05;
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      const base = 1100 + Math.random() * 300;
      o.frequency.setValueAtTime(base * 1.35, t);
      o.frequency.exponentialRampToValueAtTime(base * 0.75, t + 0.24);
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1900;
      f.Q.value = 4;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.02, t + 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      o.connect(f).connect(g).connect(pan);
      o.start(t);
      o.stop(t + 0.3);
    }
  }

  /**
   * Every frame. `reel` is the reel slider (0..1) while a fish is on, else 0;
   * `strain` the line strain (0..1) while a fish is on, else 0.
   */
  update(dt: number, reel: number, strain: number): void {
    const ctx = this.live;
    if (!ctx) return;
    const now = ctx.currentTime;
    this.clock += dt;
    // each wave washes in and draws back
    const lap = 0.5 + 0.5 * Math.sin(this.clock * 0.9) * Math.sin(this.clock * 0.23 + 1);
    this.waveGain.gain.setTargetAtTime((0.03 + 0.1 * lap) * (0.3 + 0.7 * this.open), now, 0.25);
    this.waveFilter.frequency.setTargetAtTime(350 + 800 * lap, now, 0.3);
    this.nextGull -= dt;
    if (this.nextGull <= 0) {
      if (this.open > 0.8) this.gull();
      this.nextGull = 12 + Math.random() * 26;
    }
    // the reel's ratchet: clicks come faster the faster you wind
    if (reel > 0.03) {
      this.nextClick -= dt;
      if (this.nextClick <= 0) {
        // (and ring higher and harder the more strain is on the line)
        this.grain(2900 + 1500 * strain + Math.random() * 300, 7, 0.035 + 0.05 * strain, 0.014);
        this.nextClick = 0.2 - 0.16 * reel;
      }
    } else this.nextClick = 0;
    // the line sings above half strain
    const s = Math.max(0, strain - 0.45) / 0.55;
    this.singGain.gain.setTargetAtTime(0.028 * s * s, now, 0.08);
    this.sing.frequency.setTargetAtTime(380 + 520 * strain, now, 0.08);
  }
}
