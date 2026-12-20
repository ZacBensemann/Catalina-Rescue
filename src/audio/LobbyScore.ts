// First Light — original 6/8, dotted quarter = 58. Bass, tenor and alto
// under the brass call. The last A7 leads back into the opening pickup.
const beat = 60 / 58;
const bar = beat * 2;
const harmony = [
  [38,50,57],[36,48,55],[34,50,53],[33,49,52],
  [38,50,57],[41,48,57],[31,50,58],[33,49,55],
  [34,50,53],[36,48,55],[38,53,57],[38,50,57],
  [31,50,58],[34,50,53],[33,50,52],[33,49,52],
  [41,48,57],[36,52,55],[38,53,57],[34,50,53],
  [31,50,58],[36,52,58],[41,48,57],[33,49,55],
  [38,50,57],[41,48,57],[34,50,53],[36,52,55],
  [31,50,58],[34,50,53],[33,50,52],[33,49,55],
  [38,53,57],[36,52,55],[34,50,53],[31,50,58],
  [38,50,57],[34,50,53],[33,50,52],[33,49,55],
];
// Pairs of MIDI pitch and duration in eighths. Zero pitch is a rest.
const call = [
  [57,1,62,3,65,2],[64,4,60,2],[62,5,0,1],[0,6],
  [57,1,62,3,69,2],[67,2,65,4],[62,3,58,2,60,1],[61,5,0,1],
  [0,2,65,3,62,1],[60,3,64,3],[65,4,69,2],[62,5,0,1],
  [58,2,62,1,67,3],[65,3,62,3],[64,5,0,1],[0,6],
  [60,1,65,3,69,2],[67,4,64,2],[65,2,69,1,72,3],[70,4,65,2],
  [67,3,62,2,65,1],[64,3,67,3],[69,5,0,1],[64,3,61,2,0,1],
  [57,1,62,3,65,2],[69,4,72,2],[70,3,65,2,62,1],[67,5,0,1],
  [62,1,67,3,70,2],[69,2,65,2,62,2],[64,3,62,3],[61,5,0,1],
  [62,5,0,1],[0,3,60,2,55,1],[58,4,53,2],[55,5,0,1],
  [57,1,62,3,65,2],[62,5,0,1],[0,6],[0,6],
];
const intensity = [.72,.82,.66,.8,.94,.85,1,.92,.63,.53];
const hz = (key:number) => 440 * 2 ** ((key - 69) / 12);
type Section = {
  mix: GainNode;
  volume: GainNode;
  sources: Map<AudioScheduledSourceNode,number>;
};

export class LobbyScore {
  private readonly strings: PeriodicWave;
  private readonly horn: PeriodicWave;
  private readonly snare: AudioBuffer;
  private readonly room: AudioBuffer;
  private section?: Section;
  private index = 0;
  private next = 0;

  private readonly ctx:AudioContext;
  private readonly output:GainNode;
  constructor(ctx:AudioContext, output:GainNode) {
    this.ctx=ctx;
    this.output=output;

    const wave = (partials:number[]) => ctx.createPeriodicWave(
      new Float32Array(partials.length), Float32Array.from(partials));
    this.strings = wave([0,1,.61,.29,.28,.16,.12,.09,.062,.05,.04,.025,.016,.009]);
    this.horn = wave([0,.92,1,.56,.31,.17,.067,.036,.012]);
    // Seeded short stereo hall. Sparse early reflections, then a soft diffuse tail.
    let seed = 81;
    const noise = () => ((seed = Math.imul(seed,1664525) + 1013904223 >>> 0) / 2147483648) - 1;
    const rate = ctx.sampleRate;
    this.room = ctx.createBuffer(2, Math.ceil(rate * 1.7), rate);
    for (let ch=0; ch<2; ch++) {
      const data = this.room.getChannelData(ch);
      let filtered = 0;
      for (let i=Math.ceil(rate * .025); i<data.length; i++) {
        filtered += .26 * (noise() - filtered);
        data[i] = filtered * Math.exp(-4.1*i/rate);
      }
    }
    this.snare = ctx.createBuffer(1, Math.ceil(rate * .24), rate);
    const wire = this.snare.getChannelData(0);
    let low = 0, high = 0;
    for (let i=0; i<wire.length; i++) {
      const t = i/rate;
      high += .49 * (noise() - high);
      low += .08 * (high - low);
      wire[i] = (high-low)*Math.exp(-22*t) + .48*Math.sin(2*Math.PI*179*t)*Math.exp(-40*t);
    }
  }

  update() {
    const ctx = this.ctx, now = ctx.currentTime;
    if (!this.section) {
      const mix = ctx.createGain(), volume = ctx.createGain();
      const hall = ctx.createConvolver(), wet = ctx.createGain();
      hall.buffer = this.room;
      wet.gain.value = .53;
      mix.connect(hall).connect(wet).connect(volume);
      mix.connect(volume).connect(this.output);
      this.section = {mix,volume,sources:new Map()};
      this.index = 0;
      this.next = now + .03;
    }
    if (this.next > now + .32) return;
    const start = Math.max(this.next, now + .01);
    this.playBar(this.index, start);
    this.index = (this.index + 1) % harmony.length;
    this.next = start + bar;
  }

  private playBar(i:number, start:number) {
    const [bass,tenor,alto] = harmony[i];
    const level = intensity[i >> 2];
    const bowed = this.strings;
    this.tone(bowed,start,bass,.093*level,bar+.44,.37);
    this.tone(bowed,start+.033,tenor,.056*level,bar+.52,.5);
    this.tone(bowed,start+.065,alto,.042*level,bar+.51,.62);
    this.tone(bowed,start+.087,alto+.077,.035*level,bar+.55,.53);
    let time = start;
    const phrase = call[i];
    for (let j=0; j<phrase.length; j+=2) {
      const key = phrase[j], duration = phrase[j+1]*beat/3;
      if (key) {
        const answer = (i>=8 && i<12) || i>=33;
        this.tone(answer ? bowed : this.horn,time,key,.105*level,duration+.17,.115);
        if (i>=16 && i<32) {
          this.tone(bowed,time+.028,key+12.04,.033*level,duration+.23,.21);
        } else {
          this.tone(bowed,time+.036,key-.056,.041*level,duration+.21,.18);
        }
      }
      time += duration;
    }
    if (i>=4 && i<32) {
      this.tone(null,start,bass<36 ? bass+12 : bass,.126*level,.73,.013);
      this.tap(start+beat,.078*level);
      if (i>=16) {
        this.tap(start+beat-.031,.034*level);
        this.tap(start+5*beat/3,.045*level);
        this.tone(bowed,start+beat,tenor,.051*level,.71,.074);
      }
      if (i%8===7) {
        for (let n=0; n<5; n++) this.tap(start+beat*(1.72+.055*n),.016+.008*n);
      }
    }
  }

  private tone(wave:PeriodicWave|null, time:number, key:number, gain:number, length:number, attack:number) {
    const osc = this.ctx.createOscillator(), env = this.ctx.createGain();
    const end = time + length, pitch = hz(key);
    env.gain.setValueAtTime(0,time);
    env.gain.linearRampToValueAtTime(gain,time+attack);
    if (wave) {
      osc.setPeriodicWave(wave);
      osc.frequency.setValueAtTime(pitch*.992,time);
      osc.frequency.linearRampToValueAtTime(pitch,time+attack);
      for (let t=time+attack+.06; t<end; t+=.095) {
        osc.frequency.linearRampToValueAtTime(pitch*(1+.0027*Math.sin(32*(t-time))),t);
      }
      env.gain.linearRampToValueAtTime(gain*.81,end-length*.25);
      env.gain.linearRampToValueAtTime(0,end);
    } else {
      osc.frequency.setValueAtTime(pitch*1.5,time);
      osc.frequency.exponentialRampToValueAtTime(pitch*.71,time+.13);
      env.gain.exponentialRampToValueAtTime(.0001,end);
    }
    this.schedule(osc,env,time,end);
  }

  private tap(time:number, gain:number) {
    const hit = this.ctx.createBufferSource(), env = this.ctx.createGain();
    hit.buffer = this.snare;
    env.gain.value = gain;
    this.schedule(hit,env,time,time+this.snare.duration);
  }

  private schedule(source:AudioScheduledSourceNode, env:GainNode, time:number, end:number) {
    const section = this.section!;
    section.sources.set(source,end);
    source.connect(env).connect(section.mix);
    source.onended = () => {
      source.disconnect();
      env.disconnect();
      section.sources.delete(source);
      if (section !== this.section && !section.sources.size) section.volume.disconnect();
    };
    source.start(time);
    source.stop(end);
  }

  stop(fadeSeconds:number) {
    const section = this.section;
    if (!section) return;
    const now = this.ctx.currentTime, end = now + Math.max(0,fadeSeconds);
    // Keep the strings moving if the launch crossfade spans a bar line.
    if (this.next > now && this.next < end) this.playBar(this.index,this.next);
    this.section = undefined;
    section.volume.gain.setValueAtTime(1,now);
    section.volume.gain.linearRampToValueAtTime(0,end);
    for (const [source,finish] of section.sources) if (finish>end) source.stop(end);
    if (!section.sources.size || !fadeSeconds || this.ctx.state === 'closed') section.volume.disconnect();
  }
}
