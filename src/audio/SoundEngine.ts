export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private propOsc: OscillatorNode | null = null;
  private propSubOsc: OscillatorNode | null = null;
  private propGain: GainNode | null = null;
  private waterGain: GainNode | null = null;
  private winchOsc: OscillatorNode | null = null;
  private winchGain: GainNode | null = null;
  private muted = false;
  private initialized = false;

  public init(): void {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : 0.35;
    this.masterGain.connect(this.ctx.destination);

    // Radial prop drone
    this.propGain = this.ctx.createGain();
    this.propGain.gain.value = 0.0;
    const propFilter = this.ctx.createBiquadFilter();
    propFilter.type = 'lowpass';
    propFilter.frequency.value = 180;

    this.propOsc = this.ctx.createOscillator();
    this.propOsc.type = 'sawtooth';
    this.propOsc.frequency.value = 54;

    this.propSubOsc = this.ctx.createOscillator();
    this.propSubOsc.type = 'triangle';
    this.propSubOsc.frequency.value = 27;

    this.propOsc.connect(propFilter);
    this.propSubOsc.connect(propFilter);
    propFilter.connect(this.propGain);
    this.propGain.connect(this.masterGain);

    this.propOsc.start();
    this.propSubOsc.start();

    // Water skim noise loop
    const bufferSize = this.ctx.sampleRate * 1.5;
    const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const waterNoise = this.ctx.createBufferSource();
    waterNoise.buffer = noiseBuffer;
    waterNoise.loop = true;

    const waterFilter = this.ctx.createBiquadFilter();
    waterFilter.type = 'bandpass';
    waterFilter.frequency.value = 620;
    waterFilter.Q.value = 0.7;

    this.waterGain = this.ctx.createGain();
    this.waterGain.gain.value = 0;

    waterNoise.connect(waterFilter);
    waterFilter.connect(this.waterGain);
    this.waterGain.connect(this.masterGain);
    waterNoise.start();

    // Winch / defuser harmonic hum
    this.winchOsc = this.ctx.createOscillator();
    this.winchOsc.type = 'sine';
    this.winchOsc.frequency.value = 340;
    this.winchGain = this.ctx.createGain();
    this.winchGain.gain.value = 0;
    this.winchOsc.connect(this.winchGain);
    this.winchGain.connect(this.masterGain);
    this.winchOsc.start();

    this.initialized = true;
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : 0.35, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public updateContinuous(throttle: number, isOnWater: boolean, speedRatio: number, opsProgress: number, opsActive: boolean): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.propOsc && this.propSubOsc && this.propGain) {
      const freq = 42 + throttle * 46 + speedRatio * 14;
      this.propOsc.frequency.setTargetAtTime(freq, now, 0.08);
      this.propSubOsc.frequency.setTargetAtTime(freq * 0.5, now, 0.08);
      this.propGain.gain.setTargetAtTime(0.11 + throttle * 0.12, now, 0.08);
    }

    if (this.waterGain) {
      const targetWater = isOnWater ? Math.min(0.24, 0.06 + speedRatio * 0.2) : 0;
      this.waterGain.gain.setTargetAtTime(targetWater, now, 0.08);
    }

    if (this.winchOsc && this.winchGain) {
      this.winchOsc.frequency.setTargetAtTime(280 + opsProgress * 360, now, 0.06);
      this.winchGain.gain.setTargetAtTime(opsActive ? 0.08 : 0, now, 0.05);
    }
  }

  public stopContinuous(): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.propGain?.gain.setTargetAtTime(0, now, 0.08);
    this.waterGain?.gain.setTargetAtTime(0, now, 0.08);
    this.winchGain?.gain.setTargetAtTime(0, now, 0.05);
  }

  public playGunshot(heavy = false): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = heavy ? 'sawtooth' : 'square';
    osc.frequency.setValueAtTime(heavy ? 180 : 320, now);
    osc.frequency.exponentialRampToValueAtTime(45, now + (heavy ? 0.11 : 0.06));

    gain.gain.setValueAtTime(heavy ? 0.24 : 0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.12 : 0.065));

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + (heavy ? 0.13 : 0.07));
  }

  public playExplosion(big = true): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = big ? 0.55 : 0.28;

    const bufferSize = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / bufferSize, 1.5);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(big ? 380 : 620, now);
    filter.frequency.exponentialRampToValueAtTime(60, now + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(big ? 0.45 : 0.25, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  public playSuccessChime(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.085;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  public playHitWarning(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(140, now);
    osc.frequency.exponentialRampToValueAtTime(60, now + 0.14);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }
}
