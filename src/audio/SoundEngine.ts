import {propRpmScale} from '../game/EngineControls.ts';
import {SampledScore} from './SampledScore.ts';
import {BattlePlaylist} from './BattlePlaylist.ts';
import {startEngine} from './EngineStart.ts';
import {eruption} from './Eruption.ts';
import {thunder} from './Thunder.ts';
import {RadioChatter, type RadioEvent} from './RadioChatter.ts';
import type {SkydiveAudio} from './SkydiveAudio.ts';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  // Twin-radial engine voices (port + starboard detuned for authentic twin-prop acoustic beat)
  private portVoice?:GainNode;
  private starboardVoice?:GainNode;
  private lastLeft=0;
  private lastRight=0;
  private propOscPort: OscillatorNode | null = null;
  private propOscStbd: OscillatorNode | null = null;
  private propSubOsc: OscillatorNode | null = null;
  private propChopLfo: OscillatorNode | null = null;
  private propChopGain: GainNode | null = null;
  private propFilter: BiquadFilterNode | null = null;
  private propGain: GainNode | null = null;

  // Airspeed canopy wind rush
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  // IL-2 inspired aerodynamic stall & high-G airframe buffet rumble
  private buffetFilter: BiquadFilterNode | null = null;
  private buffetLfo: OscillatorNode | null = null;
  private buffetGain: GainNode | null = null;

  // Stall warning horn (pulsing electromechanical buzzer)
  private stallOscA: OscillatorNode | null = null;
  private stallOscB: OscillatorNode | null = null;
  private stallPulseLfo: OscillatorNode | null = null;
  private stallGain: GainNode | null = null;

  // Tropical rain patter on aluminum hull & canopy
  private rainGain: GainNode | null = null;

  // Hull water-planing roar (low hull slap + crisp spray hiss)
  private waterLowGain: GainNode | null = null;
  private waterSprayGain: GainNode | null = null;
  private waterSprayFilter: BiquadFilterNode | null = null;

  // Ops winch / mine defuser harmonic hum
  private winchOsc: OscillatorNode | null = null;
  private winchGain: GainNode | null = null;

  private noiseBuffer: AudioBuffer | null = null;
  private sinking?: { wash: AudioBufferSourceNode; hull: OscillatorNode; mix: GainNode };
  private fire?: { source: AudioBufferSourceNode; filter: BiquadFilterNode; gain: GainNode; next: number };
  private muted = false;
  private volume = 1;
  public onMuteChange?: (muted: boolean) => void;
  private initialized = false;
  private dogfight = false;
  private musicEnabled = true;
  private overture?:SampledScore;
  private action?:BattlePlaylist;

  private radio?:RadioChatter;
  private cancelStarter?:()=>void;
  private cancelEruption?:()=>void;
  private cancelThunder?:()=>void;

  unlock(){
    if(!this.initialized)this.init();
    else if(this.ctx?.state==='suspended')void this.ctx.resume();
  }

  lobbyTick(){
    if(!this.ctx || !this.masterGain || this.muted || this.ctx.state!=='running')return;
    this.overture??=new SampledScore(this.ctx,this.masterGain,new URL('../assets/audio/first-light.mp3',import.meta.url).href);
    this.overture.update();
  }

  leaveLobby(launch=false){
    this.overture?.stop(launch ? 1.45 : .25);
    if(this.overture?.failed)this.overture=undefined;
    if(launch && this.ctx && this.masterGain && !this.muted){
      this.cancelStarter?.();
      this.cancelStarter=startEngine(this.ctx,this.masterGain);
    }
  }

  // Bridge slow first-flight shader compilation with the live radial bed.
  holdIdle(){
    if(this.ctx && !this.muted)this.propGain?.gain.setTargetAtTime(.12,this.ctx.currentTime,.09);
  }

  updateRadio(event?:RadioEvent){
    if(this.muted || !this.volume || !this.dogfight || !this.ctx || !this.masterGain)return;
    this.radio??=new RadioChatter(this.ctx,this.masterGain);
    this.radio.update(event,this.volume);
  }

  stopRadio(){this.radio?.stop();}

  public init(dogfight=false): void {
    this.stopThunder();
    this.stopEruption();
    this.stopRadio();
    this.action?.stop(true);
    this.dogfight=dogfight;
    this.stopSinking();
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.masterLevel;
    this.masterGain.connect(this.ctx.destination);

    // Precompute a 2.5s pink-ish/white noise buffer reused across wind, water, buffet, rain & impacts
    const bufferSize = Math.floor(this.ctx.sampleRate * 2.5);
    this.noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this.setupTwinRadialEngines();
    this.setupWindAndBuffet();
    this.setupStallWarningHorn();
    this.setupTropicalRain();
    this.setupWaterPlaning();
    this.setupWinchHum();

    this.initialized = true;
  }

  private setupTwinRadialEngines(): void {
    if (!this.ctx || !this.masterGain) return;

    this.propFilter = this.ctx.createBiquadFilter();
    this.propFilter.type = 'lowpass';
    this.propFilter.frequency.value = 210;
    this.propFilter.Q.value = 1.6;

    // Gentle prop-blade chop modulation (amplitude flutter)
    const propMix = this.ctx.createGain();
    propMix.gain.value = 0.85;

    this.propChopLfo = this.ctx.createOscillator();
    this.propChopLfo.type = 'sine';
    this.propChopLfo.frequency.value = 18;
    this.propChopGain = this.ctx.createGain();
    this.propChopGain.gain.value = 0.14;
    this.propChopLfo.connect(this.propChopGain);
    this.propChopGain.connect(propMix.gain);

    this.propGain = this.ctx.createGain();
    this.propGain.gain.value = 0.0;

    // Port Pratt & Whitney R-1830 Twin Wasp radial
    this.propOscPort = this.ctx.createOscillator();
    this.propOscPort.type = 'sawtooth';
    this.propOscPort.frequency.value = 54;

    // Starboard radial slightly detuned (+1.6%) for rich twin-engine harmonic thrum
    this.propOscStbd = this.ctx.createOscillator();
    this.propOscStbd.type = 'sawtooth';
    this.propOscStbd.frequency.value = 54.9;

    // Deep firing-order sub fundamental
    this.propSubOsc = this.ctx.createOscillator();
    this.propSubOsc.type = 'triangle';
    this.propSubOsc.frequency.value = 27;

    const portGain = this.ctx.createGain();
    this.portVoice=portGain;
    portGain.gain.value = 0.34;
    const stbdGain = this.ctx.createGain();
    this.starboardVoice=stbdGain;
    stbdGain.gain.value = 0.32;
    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.62;

    this.propOscPort.connect(portGain);
    this.propOscStbd.connect(stbdGain);
    this.propSubOsc.connect(subGain);

    portGain.connect(this.propFilter);
    stbdGain.connect(this.propFilter);
    subGain.connect(this.propFilter);

    this.propFilter.connect(propMix);
    propMix.connect(this.propGain);
    this.propGain.connect(this.masterGain);

    this.propOscPort.start();
    this.propOscStbd.start();
    this.propSubOsc.start();
    this.propChopLfo.start();
  }

  private setupWindAndBuffet(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;

    // 1. Crisp airspeed wind rush across greenhouse canopy struts
    const windNoise = this.ctx.createBufferSource();
    windNoise.buffer = this.noiseBuffer;
    windNoise.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 480;
    this.windFilter.Q.value = 0.85;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;

    windNoise.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    windNoise.start();

    // 2. IL-2 style aerodynamic airframe buffet rumble (high-G pull-ups & stall shudder)
    const buffetNoise = this.ctx.createBufferSource();
    buffetNoise.buffer = this.noiseBuffer;
    buffetNoise.loop = true;

    this.buffetFilter = this.ctx.createBiquadFilter();
    this.buffetFilter.type = 'bandpass';
    this.buffetFilter.frequency.value = 88;
    this.buffetFilter.Q.value = 2.4;

    const buffetMod = this.ctx.createGain();
    buffetMod.gain.value = 0.7;

    this.buffetLfo = this.ctx.createOscillator();
    this.buffetLfo.type = 'sine';
    this.buffetLfo.frequency.value = 13.5;
    const lfoDepth = this.ctx.createGain();
    lfoDepth.gain.value = 0.35;
    this.buffetLfo.connect(lfoDepth);
    lfoDepth.connect(buffetMod.gain);

    this.buffetGain = this.ctx.createGain();
    this.buffetGain.gain.value = 0;

    buffetNoise.connect(this.buffetFilter);
    this.buffetFilter.connect(buffetMod);
    buffetMod.connect(this.buffetGain);
    this.buffetGain.connect(this.masterGain);

    buffetNoise.start();
    this.buffetLfo.start();
  }

  private setupStallWarningHorn(): void {
    if (!this.ctx || !this.masterGain) return;

    this.stallOscA = this.ctx.createOscillator();
    this.stallOscA.type = 'sawtooth';
    this.stallOscA.frequency.value = 620;

    this.stallOscB = this.ctx.createOscillator();
    this.stallOscB.type = 'square';
    this.stallOscB.frequency.value = 930;

    const hornFilter = this.ctx.createBiquadFilter();
    hornFilter.type = 'bandpass';
    hornFilter.frequency.value = 880;
    hornFilter.Q.value = 1.8;

    // Pulsing gate (~4.8 Hz urgent warning pulse)
    const pulseGate = this.ctx.createGain();
    pulseGate.gain.value = 0.5;
    this.stallPulseLfo = this.ctx.createOscillator();
    this.stallPulseLfo.type = 'square';
    this.stallPulseLfo.frequency.value = 4.8;
    const pulseDepth = this.ctx.createGain();
    pulseDepth.gain.value = 0.5;
    this.stallPulseLfo.connect(pulseDepth);
    pulseDepth.connect(pulseGate.gain);

    this.stallGain = this.ctx.createGain();
    this.stallGain.gain.value = 0;

    const oscBGain = this.ctx.createGain();
    oscBGain.gain.value = 0.45;

    this.stallOscA.connect(hornFilter);
    this.stallOscB.connect(oscBGain);
    oscBGain.connect(hornFilter);
    hornFilter.connect(pulseGate);
    pulseGate.connect(this.stallGain);
    this.stallGain.connect(this.masterGain);

    this.stallOscA.start();
    this.stallOscB.start();
    this.stallPulseLfo.start();
  }

  private setupTropicalRain(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;

    const rainNoise = this.ctx.createBufferSource();
    rainNoise.buffer = this.noiseBuffer;
    rainNoise.loop = true;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1650;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 5400;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;

    rainNoise.connect(hp);
    hp.connect(lp);
    lp.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    rainNoise.start();
  }

  private setupWaterPlaning(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;

    // Low turbulent hull-chine roar
    const lowNoise = this.ctx.createBufferSource();
    lowNoise.buffer = this.noiseBuffer;
    lowNoise.loop = true;

    const lowFilter = this.ctx.createBiquadFilter();
    lowFilter.type = 'bandpass';
    lowFilter.frequency.value = 230;
    lowFilter.Q.value = 0.9;

    this.waterLowGain = this.ctx.createGain();
    this.waterLowGain.gain.value = 0;

    lowNoise.connect(lowFilter);
    lowFilter.connect(this.waterLowGain);
    this.waterLowGain.connect(this.masterGain);
    lowNoise.start();

    // Crisp high-speed whitewater spray hiss
    const sprayNoise = this.ctx.createBufferSource();
    sprayNoise.buffer = this.noiseBuffer;
    sprayNoise.loop = true;

    this.waterSprayFilter = this.ctx.createBiquadFilter();
    this.waterSprayFilter.type = 'bandpass';
    this.waterSprayFilter.frequency.value = 950;
    this.waterSprayFilter.Q.value = 0.7;

    this.waterSprayGain = this.ctx.createGain();
    this.waterSprayGain.gain.value = 0;

    sprayNoise.connect(this.waterSprayFilter);
    this.waterSprayFilter.connect(this.waterSprayGain);
    this.waterSprayGain.connect(this.masterGain);
    sprayNoise.start();
  }

  private setupWinchHum(): void {
    if (!this.ctx || !this.masterGain) return;
    this.winchOsc = this.ctx.createOscillator();
    this.winchOsc.type = 'sine';
    this.winchOsc.frequency.value = 340;
    this.winchGain = this.ctx.createGain();
    this.winchGain.gain.value = 0;
    this.winchOsc.connect(this.winchGain);
    this.winchGain.connect(this.masterGain);
    this.winchOsc.start();
  }

  private get masterLevel(): number {
    return this.muted ? 0 : 0.38 * this.volume;
  }

  private applyLevel(): void {
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.masterLevel, this.ctx.currentTime, 0.04);
    }
  }

  public setVolume(percent: number): void {
    if (!Number.isFinite(percent)) return;
    this.volume = Math.max(0, Math.min(100, percent)) / 100;
    if (!this.volume) {
      this.stopThunder();
      this.stopRadio();
      this.stopEruption();
    }
    this.applyLevel();
  }

  public setMuted(m: boolean): void {
    if (this.muted === m) return;
    this.muted = m;
    if(m)this.stopThunder();
    if (m) {
      this.stopEruption();
      this.stopRadio();
      this.cancelStarter?.();
      this.leaveLobby();
      this.stopSinking();
      this.action?.stop();
    }
    this.applyLevel();
    this.onMuteChange?.(m);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  connectSkydive(audio:SkydiveAudio){
    if(this.ctx && this.masterGain && this.noiseBuffer)
      audio.connect(this.ctx,this.masterGain,this.noiseBuffer);
  }

  public setMusicEnabled(enabled:boolean):void {
    this.musicEnabled=enabled;
    if(!enabled)this.action?.stop();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public updateContinuous(
    throttle: number,
    isOnWater: boolean,
    speedRatio: number,
    opsProgress: number,
    opsActive: boolean,
    isStalling = false,
    rainIntensity = 0,
    gForce = 1,
    leftDamage = 0,
    rightDamage = 0,
    preStall = 0,
    propFine?:number
  ): void {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    if(this.dogfight && this.musicEnabled && !this.muted && this.masterGain && this.ctx.state==='running'){
      const duck=isStalling || preStall>.5;
      this.action??=new BattlePlaylist(this.ctx,this.masterGain,[
        new URL('../assets/audio/soundings.mp3',import.meta.url).href,
        new URL('../assets/audio/pursuit.mp3',import.meta.url).href,
        new URL('../assets/audio/squall.mp3',import.meta.url).href,
      ]);
      this.action.update(duck);
    }
    const clampedThr = Math.max(0, Math.min(1, throttle));
    const clampedSpd = Math.max(0, Math.min(1.5, speedRatio));

    // 1. Twin-radial Pratt & Whitney engine harmonics
    if (this.propOscPort && this.propOscStbd && this.propSubOsc && this.propGain && this.propFilter) {
      if(leftDamage!==this.lastLeft || rightDamage!==this.lastRight){
        this.portVoice?.gain.setTargetAtTime(.34*(1-leftDamage/100),now,.12);
        this.starboardVoice?.gain.setTargetAtTime(.32*(1-rightDamage/100),now,.12);
        this.lastLeft=leftDamage;
        this.lastRight=rightDamage;
      }
      const rpm=propRpmScale(propFine);
      const baseFreq = (38 + clampedThr * 52 + clampedSpd * 18)*rpm;
      this.propOscPort.frequency.setTargetAtTime(baseFreq, now, 0.07);
      this.propOscStbd.frequency.setTargetAtTime(baseFreq * 1.016, now, 0.07);
      this.propSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.07);
      this.propFilter.frequency.setTargetAtTime(160 + clampedThr * 280 + clampedSpd * 110, now, 0.08);
      this.propGain.gain.setTargetAtTime((0.11 + clampedThr * 0.14)*(1-(leftDamage+rightDamage)/200), now, 0.08);
      if (this.propChopLfo) {
        this.propChopLfo.frequency.setTargetAtTime((13 + clampedThr * 17 + clampedSpd * 5)*rpm, now, 0.08);
      }
    }

    // 2. Crisp airspeed wind rush rising quadratically with airspeed
    if (this.windGain && this.windFilter) {
      const windLevel = Math.min(0.24, Math.pow(clampedSpd, 1.55) * 0.17);
      this.windGain.gain.setTargetAtTime(windLevel, now, 0.09);
      this.windFilter.frequency.setTargetAtTime(340 + clampedSpd * 980, now, 0.09);
    }

    // 3. IL-2 inspired aerodynamic buffet rumble (high-G load + stall shudder)
    if (this.buffetGain && this.buffetFilter && this.buffetLfo) {
      const gLoad = Math.abs(gForce);
      const highGBuffet = Math.max(0, (gLoad - 1.65) / 2.6);
      // Follow the airframe's normalized pre-stall shudder on the existing noise channel.
      const stallBuffet = isStalling ? 0.85 : 0.45 * Math.max(0, Math.min(1, preStall));
      const buffetIntensity = Math.min(1, Math.max(highGBuffet * 0.72, stallBuffet));
      this.buffetGain.gain.setTargetAtTime(buffetIntensity * 0.34, now, 0.06);
      this.buffetFilter.frequency.setTargetAtTime(isStalling ? 76 : 95 + highGBuffet * 45, now, 0.08);
      this.buffetLfo.frequency.setTargetAtTime(isStalling ? 16.5 : 11 + highGBuffet * 6, now, 0.08);
    }

    // 4. Cockpit stall warning horn
    if (this.stallGain) {
      this.stallGain.gain.setTargetAtTime(isStalling ? 0.085 : 0, now, 0.04);
    }

    // 5. Tropical rain ambience scaling smoothly with weather.rainIntensity
    if (this.rainGain) {
      const rain = Math.max(0, Math.min(1, rainIntensity));
      this.rainGain.gain.setTargetAtTime(rain * 0.14, now, 0.15);
    }

    // 6. Dual-layer hull water-planing roar
    if (this.waterLowGain && this.waterSprayGain && this.waterSprayFilter) {
      const lowTarget = isOnWater ? Math.min(0.26, 0.06 + clampedSpd * 0.22) : 0;
      const sprayTarget = isOnWater ? Math.min(0.22, 0.02 + clampedSpd * 0.24) : 0;
      this.waterLowGain.gain.setTargetAtTime(lowTarget, now, 0.07);
      this.waterSprayGain.gain.setTargetAtTime(sprayTarget, now, 0.07);
      this.waterSprayFilter.frequency.setTargetAtTime(750 + clampedSpd * 1150, now, 0.08);
    }

    // 7. Winch / defuser hum
    if (this.winchOsc && this.winchGain) {
      this.winchOsc.frequency.setTargetAtTime(280 + opsProgress * 360, now, 0.06);
      this.winchGain.gain.setTargetAtTime(opsActive ? 0.08 : 0, now, 0.05);
    }
  }

  public setEngineFire(active: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    if (!active) {
      if (this.fire) {
        const { source, gain } = this.fire;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0, now, .025);
        source.stop(now + .15);
        this.fire = undefined;
      }
      return;
    }
    if (!this.fire) {
      const source = this.ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      source.loop = true;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 290;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      source.connect(filter).connect(gain).connect(this.masterGain);
      source.start();
      this.fire = { source, filter, gain, next: now };
    }
    const fire = this.fire;
    if (now < fire.next) return;
    // Open the low-pass briefly for irregular pops above the steady rumble.
    fire.filter.frequency.setTargetAtTime(1300 + Math.random() * 2300, now, .002);
    fire.filter.frequency.setTargetAtTime(290, now + .008, .009);
    fire.gain.gain.setTargetAtTime(.17 + Math.random() * .12, now, .004);
    fire.gain.gain.setTargetAtTime(.15, now + .01, .024);
    fire.next = now + .06 + Math.random() * .17;
  }

  public stopContinuous(): void {
    this.stopThunder();
    this.stopEruption();
    this.stopRadio();
    this.cancelStarter?.();
    this.action?.stop();
    this.setEngineFire(false);
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.propGain?.gain.setTargetAtTime(0, now, 0.08);
    this.windGain?.gain.setTargetAtTime(0, now, 0.08);
    this.buffetGain?.gain.setTargetAtTime(0, now, 0.06);
    this.stallGain?.gain.setTargetAtTime(0, now, 0.04);
    this.rainGain?.gain.setTargetAtTime(0, now, 0.1);
    this.waterLowGain?.gain.setTargetAtTime(0, now, 0.08);
    this.waterSprayGain?.gain.setTargetAtTime(0, now, 0.08);
    this.winchGain?.gain.setTargetAtTime(0, now, 0.05);
  }

  public playGunshot(heavy = false, flak = false): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Layer 1: Punchy low-end breech thump
    const bodyOsc = this.ctx.createOscillator();
    const bodyGain = this.ctx.createGain();
    bodyOsc.type = flak ? 'sawtooth' : heavy ? 'sawtooth' : 'triangle';
    const startFreq = flak ? 145 : heavy ? 210 : 310;
    const dur = flak ? 0.18 : heavy ? 0.12 : 0.07;

    bodyOsc.frequency.setValueAtTime(startFreq, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(36, now + dur);

    bodyGain.gain.setValueAtTime(flak ? 0.34 : heavy ? 0.28 : 0.19, now);
    bodyGain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.015);

    bodyOsc.connect(bodyGain);
    bodyGain.connect(this.masterGain);
    bodyOsc.start(now);
    bodyOsc.stop(now + dur + 0.02);

    // Layer 2: Sharp ballistic muzzle crack (filtered noise transient)
    if (this.noiseBuffer) {
      const crack = this.ctx.createBufferSource();
      crack.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(flak ? 720 : heavy ? 1150 : 1850, now);
      filter.Q.value = 0.8;

      const crackGain = this.ctx.createGain();
      const crackDur = flak ? 0.16 : heavy ? 0.095 : 0.055;
      crackGain.gain.setValueAtTime(flak ? 0.36 : heavy ? 0.26 : 0.2, now);
      crackGain.gain.exponentialRampToValueAtTime(0.001, now + crackDur);

      crack.connect(filter);
      filter.connect(crackGain);
      crackGain.connect(this.masterGain);
      crack.start(now, Math.random() * 1.2, crackDur + 0.01);
    }
  }

  // The loss camera stops the normal flight loops every frame. Keep the
  // one-shot independent so it can finish unless the pilot leaves the scene.
  public stopSinking(): void {
    if (!this.sinking || !this.ctx) return;
    const { wash, hull, mix } = this.sinking;
    this.sinking = undefined;
    const now = this.ctx.currentTime;
    if (this.ctx.state !== 'running') mix.disconnect();
    mix.gain.setTargetAtTime(0, now, .003);
    wash.stop(now + .016);
    hull.stop(now + .016);
  }

  public playSinking(): void {
    const ctx = this.ctx;
    if (!this.initialized || !ctx || ctx.state !== 'running' || !this.masterGain || !this.noiseBuffer || this.muted || this.sinking) return;
    const now = ctx.currentTime;
    const mix = ctx.createGain();
    mix.connect(this.masterGain);
    // The first rush of spray gives way to muffled water over the cabin.
    const wash = ctx.createBufferSource();
    const filter = ctx.createBiquadFilter();
    const splash = ctx.createGain();
    wash.buffer = this.noiseBuffer;
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(4100, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + .53);
    splash.gain.setValueAtTime(0, now);
    splash.gain.linearRampToValueAtTime(.74, now + .035);
    splash.gain.exponentialRampToValueAtTime(.42, now + .36);
    splash.gain.exponentialRampToValueAtTime(.001, now + 1.15);
    wash.connect(filter).connect(splash).connect(mix);
    wash.onended = () => {
      wash.disconnect(); filter.disconnect(); splash.disconnect(); mix.disconnect();
      if (this.sinking?.wash === wash) this.sinking = undefined;
    };
    wash.start(now);
    wash.stop(now + 1.16);

    const hull = ctx.createOscillator();
    const groan = ctx.createGain();
    hull.type = 'triangle';
    hull.frequency.setValueAtTime(132, now + .1);
    hull.frequency.exponentialRampToValueAtTime(64, now + .94);
    groan.gain.setValueAtTime(0, now + .1);
    groan.gain.linearRampToValueAtTime(.29, now + .28);
    groan.gain.exponentialRampToValueAtTime(.001, now + 1.12);
    hull.connect(groan).connect(mix);
    hull.onended = () => { hull.disconnect(); groan.disconnect(); };
    hull.start(now + .1);
    hull.stop(now + 1.13);
    this.sinking = { wash, hull, mix };
  }

  public playDeckGear(phase:'arrest'|'launch'):void {
    const ctx=this.ctx,output=this.masterGain,buffer=this.noiseBuffer;
    if(!this.initialized || !ctx || !output || !buffer || this.muted)return;
    // A steel hook taking load, then the cable running out. The catapult
    // reverses the sweep as the shuttle accelerates along the rail.
    const arrest=phase==='arrest';
    const layer=(delay:number,start:number,end:number,level:number,length:number,q:number)=>{
      const t=ctx.currentTime+delay;
      const sound=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
      sound.buffer=buffer;
      sound.loop=true;
      filter.type='bandpass';
      filter.Q.value=q;
      filter.frequency.setValueAtTime(start,t);
      filter.frequency.exponentialRampToValueAtTime(end,t+length);
      gain.gain.setValueAtTime(.0001,t);
      gain.gain.linearRampToValueAtTime(level,t+.009);
      gain.gain.exponentialRampToValueAtTime(.001,t+length);
      sound.connect(filter).connect(gain).connect(output);
      sound.onended=()=>{sound.disconnect(); filter.disconnect(); gain.disconnect();};
      sound.start(t);
      sound.stop(t+length+.01);
    };
    layer(0,260,65,.95,.35,.85);
    layer(.026,2300,590,.45,.14,2.6);
    layer(.07,arrest?1750:170,arrest?150:2800,.49,arrest?1.65:2.3,.72);
  }

  public playWingStrike(): void {
    const ctx = this.ctx;
    if (!this.initialized || !ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = ctx.currentTime;
    // A short, bent metal note under the initial crack of the spar.
    const spar = ctx.createOscillator();
    const body = ctx.createGain();
    spar.type = 'triangle';
    spar.frequency.setValueAtTime(465, now);
    spar.frequency.exponentialRampToValueAtTime(131, now + .085);
    body.gain.setValueAtTime(.46, now);
    body.gain.exponentialRampToValueAtTime(.001, now + .16);
    spar.connect(body).connect(this.masterGain);
    spar.onended = () => { spar.disconnect(); body.disconnect(); };
    spar.start(now);
    spar.stop(now + .17);

    // A second, brighter scrape as the trailing edge tears free.
    const noise = ctx.createBufferSource();
    const edge = ctx.createBiquadFilter();
    const scrape = ctx.createGain();
    noise.buffer = this.noiseBuffer;
    edge.type = 'bandpass';
    edge.Q.value = 1.4;
    edge.frequency.setValueAtTime(940, now);
    edge.frequency.exponentialRampToValueAtTime(3600, now + .07);
    edge.frequency.exponentialRampToValueAtTime(740, now + .34);
    scrape.gain.setValueAtTime(.92, now);
    scrape.gain.exponentialRampToValueAtTime(.13, now + .045);
    scrape.gain.linearRampToValueAtTime(.5, now + .07);
    scrape.gain.exponentialRampToValueAtTime(.001, now + .34);
    noise.connect(edge).connect(scrape).connect(this.masterGain);
    noise.onended = () => { noise.disconnect(); edge.disconnect(); scrape.disconnect(); };
    noise.start(now);
    noise.stop(now + .35);
  }

  private stopThunder(){
    this.cancelThunder?.();
    this.cancelThunder=undefined;
  }

  public playThunder(distanceMeters:number,pan=0){
    if(!this.ctx || this.ctx.state!=='running' || !this.masterGain || !this.noiseBuffer ||
      this.muted || !this.volume || !Number.isFinite(distanceMeters) || !Number.isFinite(pan))return;
    this.stopThunder();
    this.cancelThunder=thunder(this.ctx,this.noiseBuffer,this.masterGain,distanceMeters,pan);
  }

  private stopEruption(){
    this.cancelEruption?.();
    this.cancelEruption=undefined;
  }

  public playEruption(distanceMeters:number,pan=0){
    if(!this.ctx || this.ctx.state!=='running' || !this.masterGain || !this.noiseBuffer ||
      this.muted || !this.volume || !Number.isFinite(distanceMeters) || !Number.isFinite(pan))return;
    this.stopEruption();
    this.cancelEruption=eruption(this.ctx,this.noiseBuffer,this.masterGain,Math.max(0,distanceMeters),pan);
  }

  public playExplosion(big = true): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = big ? 0.85 : 0.36;

    // Layer 1: Sub-bass detonation shockwave
    const subOsc = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(big ? 105 : 140, now);
    subOsc.frequency.exponentialRampToValueAtTime(22, now + dur * 0.72);
    subGain.gain.setValueAtTime(big ? 0.52 : 0.28, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.75);
    subOsc.connect(subGain);
    subGain.connect(this.masterGain);
    subOsc.start(now);
    subOsc.stop(now + dur * 0.78);

    // Layer 2: Thunderous roaring fire & debris tail
    const bufferSize = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      const env = Math.pow(1 - i / bufferSize, 1.35);
      d[i] = (Math.random() * 2 - 1) * env;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(big ? 580 : 880, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + dur);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(big ? 0.56 : 0.3, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
  }

  public playHitWarning(): void {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Metallic hull impact thud
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.16);
    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.18);

    // Brief aluminum ping crack
    if (this.noiseBuffer) {
      const hit = this.ctx.createBufferSource();
      hit.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      bp.Q.value = 3.0;
      const hg = this.ctx.createGain();
      hg.gain.setValueAtTime(0.22, now);
      hg.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      hit.connect(bp);
      bp.connect(hg);
      hg.connect(this.masterGain);
      hit.start(now, Math.random() * 1.1, 0.09);
    }
  }
}
