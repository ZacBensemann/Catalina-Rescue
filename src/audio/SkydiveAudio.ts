import type {Skydive} from '../game/Skydive.ts';

// Reuse SoundEngine's noise and output. This layer owns neither the audio
// context nor the user's volume, so a mute also silences scheduled sounds.
function wind(ctx:AudioContext,noise:AudioBuffer,output:GainNode,rate:number,low:boolean,side=0){
  const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
  source.buffer=noise;
  source.loop=true;
  source.playbackRate.value=rate;
  filter.type=low?'lowpass':'bandpass';
  filter.Q.value=low?1.8:.65;
  gain.gain.value=0;
  const pan=side && ctx.createStereoPanner?.();
  source.connect(filter).connect(gain);
  if(pan){
    pan.pan.value=side;
    gain.connect(pan).connect(output);
  }else gain.connect(output);
  source.start(ctx.currentTime,low?0:noise.duration*(side>0?.73:.41));
  return {source,filter,gain,pan};
}

function layers(ctx:AudioContext,output:AudioNode,noise:AudioBuffer){
  const bus=ctx.createGain();
  bus.connect(output);
  return {ctx,noise,bus,pressure:wind(ctx,noise,bus,.57,true),
    rush:wind(ctx,noise,bus,1.03,false,-.66),wake:wind(ctx,noise,bus,.91,false,.66)};
}

export class SkydiveAudio {
  private bed?:ReturnType<typeof layers>;
  private events=new Set<AudioBufferSourceNode>();
  private paused=false;
  private phase?:Skydive['phase'];
  private flared=false;
  private time=0;
  private next=0;
  private lastYaw=0;

  connect(ctx:AudioContext,output:AudioNode,noise:AudioBuffer){
    if(this.bed?.ctx===ctx)return;
    this.dispose();
    if(ctx.state==='closed')return;
    this.bed=layers(ctx,output,noise);
    this.bed.bus.gain.value=this.paused?0:1;
  }

  // Each short sound is a filtered cut of the same buffer. Envelope timing
  // stays on the audio clock even during a slow camera or terrain frame.
  private burst(delay:number,duration:number,from:number,to:number,peak:number,attack=.009){
    const {ctx,noise,bus}=this.bed!;
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
    const at=ctx.currentTime+delay,end=at+duration;
    source.buffer=noise;
    filter.type=from<550?'lowpass':'bandpass';
    filter.Q.value=from<550?3.5:.85;
    filter.frequency.setValueAtTime(from,at);
    filter.frequency.exponentialRampToValueAtTime(to,end);
    gain.gain.setValueAtTime(0,at);
    gain.gain.linearRampToValueAtTime(peak,at+attack);
    gain.gain.exponentialRampToValueAtTime(.0001,end);
    source.connect(filter).connect(gain).connect(bus);
    this.events.add(source);
    source.onended=()=>{
      source.disconnect();
      filter.disconnect();
      gain.disconnect();
      this.events.delete(source);
    };
    source.start(at,Math.random()*Math.max(0,noise.duration-duration));
    source.stop(end+.01);
  }

  update(s:Skydive,dt:number){
    const bed=this.bed;
    if(!bed || this.paused || !Number.isFinite(dt) || dt<=0)return;
    const {ctx,pressure,rush,wake}=bed;
    const changed=this.phase!==s.phase;
    const canPlay=ctx.state==='running';
    const turning=this.phase?Math.min(1,Math.abs(s.yaw-this.lastYaw)/dt*.6):0;
    this.lastYaw=s.yaw;
    this.phase=s.phase;
    this.time+=dt;
    if(s.phase==='freefall')this.flared=false;
    if(changed && canPlay){
      if(s.phase==='freefall'){
        // A short gust at the door, then a low pulse as the slipstream hits.
        this.burst(0,.72,760,2750,.35,.09);
        this.burst(.09,.64,260,75,.72,.04);
      }else if(s.phase==='opening'){
        // Lines running out, followed by the two sides of the canopy filling.
        this.burst(0,.36,4200,850,.52);
        this.burst(.11,.47,970,260,.56,.025);
        this.burst(.49,.68,440,75,1.3,.018);
        this.burst(.57,.48,2250,340,.55);
        this.burst(.85,.87,290,80,.93,.032);
      }else if(s.phase==='landed'){
        const weight=s.safe?Math.min(1,.34+s.impactSpeed*.1):1.22;
        this.burst(0,.36,275,56,1.4*weight);
        this.burst(.018,.33,1850,370,.41*weight);
        this.burst(.14,.43,380,96,.78*weight);
        this.burst(.28,.95,1650,260,.29,.13);
      }
    }
    // In the final twelve metres the brakes reduce the normal 5.5 m/s
    // descent. Sound the fabric loading once, only when braking takes hold.
    if(!this.flared && s.phase==='canopy' && s.flare>.15){
      this.flared=true;
      if(canPlay){
        this.burst(0,.42,1940,480,.25,.044);
        this.burst(.07,.66,480,110,.48,.084);
      }
    }
    if(!canPlay || (!changed && this.time<this.next))return;
    // Smooth the persistent layers at 25 Hz. No per-frame audio nodes.
    this.next=this.time+.04;
    const now=ctx.currentTime;
    if(s.phase==='landed'){
      pressure.gain.gain.setTargetAtTime(0,now,.075);
      rush.gain.gain.setTargetAtTime(0,now,.05);
      wake.gain.gain.setTargetAtTime(0,now,.05);
      this.next=Infinity;
      return;
    }
    const speed=Math.min(1,s.airspeed/50);
    const flutter=1+.11*Math.sin(this.time*6.2)+.055*Math.sin(this.time*13.7);
    const turbulence=flutter+.18*turning;
    pressure.filter.frequency.setTargetAtTime(90+185*speed*turbulence,now,.09);
    const blast=s.rush,swirl=.17*Math.sin(this.time*3.73)+.09*Math.sin(this.time*8.44);
    pressure.gain.gain.setTargetAtTime((.08+.75*speed+.26*blast)*flutter,now,.075);
    const hiss=(.02+.16*speed+.15*blast)*turbulence;
    const frequency=470+1100*speed+280*turning+610*blast;
    rush.filter.frequency.setTargetAtTime(frequency*(1+swirl*.5),now,.06);
    wake.filter.frequency.setTargetAtTime(frequency*(1-swirl*.6),now,.06);
    rush.gain.gain.setTargetAtTime(hiss*(1+swirl),now,.065);
    wake.gain.gain.setTargetAtTime(hiss*(1-swirl),now,.065);
  }

  pause(paused:boolean){
    this.paused=paused;
    const bed=this.bed;
    if(!bed)return;
    const now=bed.ctx.currentTime;
    bed.bus.gain.setTargetAtTime(paused?0:1,now,.012);
    if(paused)for(const event of this.events)event.stop(now+.045);
  }

  dispose(){
    const bed=this.bed;
    if(!bed)return;
    this.bed=undefined;
    for(const event of this.events)event.stop();
    this.events.clear();
    for(const voice of [bed.pressure,bed.rush,bed.wake]){
      voice.source.stop();
      voice.source.disconnect();
      voice.filter.disconnect();
      voice.gain.disconnect();
      if(voice.pan)voice.pan.disconnect();
    }
    bed.bus.disconnect();
    this.phase=undefined;
    this.flared=false;
    this.next=this.time=0;
  }
}
