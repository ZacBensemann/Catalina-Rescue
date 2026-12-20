export type RadioEvent = 'hit' | 'kill' | 'six' | 'tracking' | 'loss';
type Call = RadioEvent | 'patrol';

const lines: Record<Call, string[]> = {
  hit: ["I've been hit!", "Taking fire!", "I'm taking hits here!", "They've got my range!", "I'm hit, still flying!"],
  kill: ["Kill confirmed.", "That's a splash!", "Good shooting. He's down.", "Confirmed. One down.", "You got him!"],
  six: ["Bogey on your six!", "Check six!", "Bandit on your tail!", "Watch your back, you've got company!"],
  tracking: ["Tracking ahead.", "Tally ho, dead ahead.", "Eyes on the bandit.", "Contact, twelve o'clock."],
  loss: ["We've lost one.", "Mayday, I'm going down!", "One of ours is down.", "I'm hit! Bailing out!"],
  patrol: [
    "Red Two, radio check.", "Blue flight, keep a sharp lookout.", "Able Leader, reading you clear.",
    "Red Three, in the clear.", "Blue Two, say again?", "Eyes up, watch the sun.",
    "Roger that, Red Leader.", "Control, this is Able Two. Over.", "Blue Leader, scanning high.",
    "Red flight, keep it tight.", "Copy, switching over.", "Able Three, keep me posted."
  ]
};

const priority: Record<Call, number> = { patrol: 0, tracking: 1, loss: 2, hit: 3, six: 4, kill: 5 };
const spacing: Record<Call, number> = { patrol: 16, tracking: 21, loss: 12, hit: 10, six: 13, kill: 4 };

// The browser's speech channel sits outside the game mix. Use only installed
// voices and never queue behind another speaker (including accessibility tools).
export class RadioChatter {
  private readonly synth = typeof window !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined'
    ? window.speechSynthesis : undefined;
  private voices: SpeechSynthesisVoice[] = [];
  private retry = 0;
  private active?: SpeechSynthesisUtterance;
  private pending?: RadioEvent;
  private expires = 0;
  private next = 0;
  private patrol = 0;
  private ready: Partial<Record<Call, number>> = {};
  private last: Partial<Record<Call, number>> = {};
  private noise?: AudioBuffer;

  private readonly ctx: AudioContext;
  private readonly output: GainNode;
  constructor(ctx: AudioContext, output: GainNode) {
    this.ctx = ctx;
    this.output = output;
  }

  update(event?: RadioEvent, volume = 1) {
    const synth = this.synth;
    if (!synth || this.ctx.state !== 'running' || document.hidden) return;
    const now = this.ctx.currentTime;
    if (!this.patrol) this.patrol = now + 4 + Math.random() * 4;
    if (this.pending && now > this.expires) this.pending = undefined;
    // Keep one fresh report. A kill can supersede an unspoken sighting.
    if (event && now >= (this.ready[event] ?? 0) &&
        (!this.pending || priority[event] > priority[this.pending])) {
      this.pending = event;
      this.expires = now + (event === 'kill' ? 3.5 : 1.8);
    }
    if (this.active || now < this.next || (!this.pending && now < this.patrol)) return;
    if (now < this.retry || synth.speaking || synth.pending || synth.paused) return;
    if (!this.voices.length) {
      this.retry = now + 3;
      this.voices = synth.getVoices().filter(v => v.localService && /^en([-_]|$)/i.test(v.lang));
      if (!this.voices.length) return;
      this.retry = 0;
    }
    const call = this.pending ?? 'patrol';
    this.pending = undefined;
    const options = lines[call];
    const previous = this.last[call];
    let index = Math.floor(Math.random() * (options.length - (previous === undefined ? 0 : 1)));
    if (previous !== undefined && index >= previous) index++;
    this.last[call] = index;
    const message = new SpeechSynthesisUtterance(options[index]);
    const pilot = call === 'hit' || call === 'tracking' ? 0 : call === 'kill' || call === 'six' ? 1 : 2 + index;
    message.voice = this.voices[pilot % this.voices.length];
    message.lang = message.voice.lang;
    message.pitch = [.89, 1, .95, 1.04][pilot % 4];
    message.rate = call === 'six' || call === 'hit' ? 1.16 : 1.05;
    message.volume = (call === 'patrol' ? .26 : .41) * volume;
    this.ready[call] = now + spacing[call];
    this.patrol = now + 16 + Math.random() * 15;
    this.active = message;
    message.onstart = () => { if (this.active === message) this.squelch(.058); };
    const finish = (success: boolean) => {
      if (this.active !== message) return;
      this.active = undefined;
      this.next = this.ctx.currentTime + (success ? 1.1 : 8);
      if (success) this.squelch(.11);
      else this.voices = [];
    };
    message.onend = () => finish(true);
    message.onerror = () => finish(false);
    try { synth.speak(message); } catch { finish(false); }
  }

  stop() {
    this.pending = undefined;
    this.patrol = 0;
    if (!this.active) return;
    this.active = undefined;
    // cancel() affects the whole document. Leave other queued utterances alone.
    if (this.synth?.speaking && !this.synth.pending) this.synth.cancel();
  }

  private squelch(duration: number) {
    const ctx = this.ctx;
    if (ctx.state !== 'running' || document.hidden) return;
    if (!this.noise) {
      this.noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * .12), ctx.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    }
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), env = ctx.createGain();
    source.buffer = this.noise;
    filter.type = 'bandpass';
    filter.frequency.value = 1950;
    filter.Q.value = .85;
    const t = ctx.currentTime;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(.13, t + .003);
    env.gain.exponentialRampToValueAtTime(.001, t + duration);
    source.connect(filter).connect(env).connect(this.output);
    source.onended = () => { source.disconnect(); filter.disconnect(); env.disconnect(); };
    source.start(t, 0, duration);
  }
}
