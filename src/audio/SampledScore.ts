// The bundled MP3s are small enough to retain when the network goes
// away. Cache in-flight requests too, including a launch during lobby warmup.
const compressed=new Map<string,Promise<ArrayBuffer | null>>();

function scoreBytes(url:string):Promise<ArrayBuffer | null>{
  const existing=compressed.get(url);
  if(existing)return existing;
  const pending=Promise.resolve().then(async()=>{
    const response=await fetch(url);
    if(!response.ok)throw new Error('Unavailable music track');
    const bytes=await response.arrayBuffer();
    if(!bytes.byteLength)throw new Error('Empty music track');
    return bytes;
  }).catch(()=>{
    // A failed speculative warmup should not block a later request to play.
    compressed.delete(url);
    return null;
  });
  compressed.set(url,pending);
  return pending;
}

export async function prepareScore(url:string):Promise<boolean>{
  return !!url && !!await scoreBytes(url);
}

// Decoding detaches its argument. Keep compressed bytes intact and share
// one PCM buffer per context, even across concurrent player construction.
const decoded=new WeakMap<AudioContext,Map<string,Promise<AudioBuffer>>>();

async function decode(ctx:AudioContext,url:string){
  const bytes=await scoreBytes(url);
  if(!bytes)throw new Error('Unavailable music track');
  const buffer=await ctx.decodeAudioData(bytes.slice(0));
  if(!buffer.length)throw new Error('Empty music track');
  // Preserve the exact loop duration and taper MP3 endpoint discontinuities.
  const edge=Math.min(Math.round(buffer.sampleRate*.002),Math.floor(buffer.length/2));
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const data=buffer.getChannelData(ch);
    for(let i=0;i<edge;i++){
      const gain=.5-.5*Math.cos(Math.PI*i/edge);
      data[i]*=gain;
      data[data.length-1-i]*=gain;
    }
  }
  return buffer;
}

// Lobby and flight ticks request playback, so a late download cannot start after a mute.
type Playback = { source:AudioBufferSourceNode, bus:GainNode, ducked:boolean };

export class SampledScore {
  private readonly ctx:AudioContext;
  private readonly output:GainNode;
  private readonly url:string;
  private readonly retain:boolean;
  private buffer?:AudioBuffer;
  private requested=false;
  private unavailable=false;
  private playing?:Playback;
  private fading?:Playback;

  constructor(ctx:AudioContext, output:GainNode, url:string, retain=true){
    this.ctx=ctx;
    this.output=output;
    this.url=url;
    this.retain=retain;
    this.unavailable=!url || typeof fetch!=='function' ||
      typeof ctx.decodeAudioData!=='function' || typeof ctx.createBufferSource!=='function';
  }

  get failed(){return this.unavailable;}
  get ready(){return !!this.buffer;}
  get duration(){return this.buffer ? this.buffer.length/this.buffer.sampleRate : 0;}

  prepare(){
    if(this.requested || this.unavailable)return;
    this.requested=true;
    void this.load();
  }

  private async load(){
    // The playlist owns its own two slots. Do not retain those decoded
    // buffers in the context cache after their crossfade finishes.
    if(!this.retain){
      try{this.buffer=await decode(this.ctx,this.url);}
      catch{this.unavailable=true;}
      return;
    }
    let tracks=decoded.get(this.ctx);
    if(!tracks){
      tracks=new Map();
      decoded.set(this.ctx,tracks);
    }
    let loading=tracks.get(this.url);
    if(!loading){
      loading=decode(this.ctx,this.url);
      tracks.set(this.url,loading);
    }
    try{
      this.buffer=await loading;
    }catch{
      // Avoid retrying every frame.
      tracks.delete(this.url);
      this.unavailable=true;
    }
  }

  private release(track:Playback){
    track.source.onended=null;
    track.source.disconnect();
    track.bus.disconnect();
    if(this.fading===track)this.fading=undefined;
    if(this.playing===track)this.playing=undefined;
  }

  /** Returns true only once playback starts. Call on the ordinary sound tick. */
  update(ducked=false,offset=0):boolean {
    const ctx=this.ctx;
    if(this.unavailable || ctx.state!=='running')return false;
    this.prepare();
    if(!this.buffer)return false;
    const level=ducked ? .048 : .2;
    if(this.playing){
      if(this.playing.ducked!==ducked){
        this.playing.ducked=ducked;
        this.playing.bus.gain.setTargetAtTime(level,ctx.currentTime,ducked ? .06 : .45);
      }
      return true;
    }

    // Quick pause/resume must not layer another copy over the old release.
    if(this.fading){
      this.fading.source.stop();
      this.release(this.fading);
    }
    const source=ctx.createBufferSource(), bus=ctx.createGain();
    const track={source,bus,ducked};
    source.buffer=this.buffer;
    source.loop=true;
    source.connect(bus);
    bus.connect(this.output);
    source.onended=()=>this.release(track);
    bus.gain.value=0;
    bus.gain.setTargetAtTime(level,ctx.currentTime,.15);
    source.start(0,offset);
    this.playing=track;
    return true;
  }

  stop(fadeSeconds=.18){
    if(this.fading && fadeSeconds===0){
      this.fading.source.stop();
      this.release(this.fading);
    }
    const track=this.playing;
    if(!track)return;
    this.playing=undefined;
    const ctx=this.ctx;
    if(ctx.state!=='running' || !(fadeSeconds>0) || !Number.isFinite(fadeSeconds)){
      track.source.stop();
      this.release(track);
      return;
    }
    this.fading=track;
    const now=ctx.currentTime, end=now+fadeSeconds, gain=track.bus.gain;
    if(typeof gain.cancelAndHoldAtTime==='function')gain.cancelAndHoldAtTime(now);
    else {
      const level=gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(level,now);
    }
    gain.linearRampToValueAtTime(0,end);
    track.source.stop(end);
  }
}
