// "Soundings" — a 32-bar original in 6/8. Each column is a bar. The low
// strings move underneath a slower line, with room for the radio between calls.
const eighth=.3125, bar=6*eighth;
const bass=[
  38,38,34,34,41,36,38,33, 38,41,36,36,34,31,33,33,
  34,36,38,38,31,34,33,36, 41,36,34,31,38,36,33,33
];
const viola=[
  57,53,53,55,57,55,53,52, 53,57,55,52,50,50,52,49,
  53,55,57,60,58,53,52,55, 57,55,53,50,53,52,50,49
];
const dynamics=[.58,.7,.8,.67,.88,1,.72,.47];
// Two opposing bow strokes per dotted beat, opening up into a full gallop.
const march=[1,0,.48,.83,0,.55], gallop=[1,.37,.58,.85,.4,.64];
// [eighth within the bar, MIDI note, length in eighths]
const horn:Record<number,number[][]>={
  // First Light's A–D–F–E call, compressed across two bars.
  0:[[1,57,2],[3,62,3]], 1:[[0,65,3],[3,64,2]],
  2:[[3,62,2],[5,65,1]], 3:[[0,67,4]], 4:[[0,65,3],[3,60,2]],
  6:[[1,62,4]], 10:[[3,60,2],[5,62,1]], 11:[[0,67,4],[4,64,2]],
  12:[[0,65,5]], 14:[[0,64,3],[3,61,2]],
  16:[[1,62,2],[3,65,2],[5,69,1]], 17:[[0,67,5]],
  18:[[0,57,1],[1,62,5]], 19:[[0,65,2],[2,64,4]], 20:[[0,62,5]],
  22:[[2,64,3]], 23:[[0,67,4]], 24:[[0,69,3],[3,65,2]],
  25:[[0,64,5]], 26:[[1,62,4]], 29:[[3,60,2]], 30:[[0,57,5]]
};

type Voice={osc:OscillatorNode,env:GainNode};
type Ensemble={bus:GainNode,voices:Set<Voice>,ducked:boolean};

/** The flight audio tick schedules one bar at a time against the audio clock.
 * No separate timer, downloaded samples or per-frame node creation. */
export class BattleScore {
  private readonly ctx:AudioContext;
  private readonly output:GainNode;
  private readonly strings:PeriodicWave;
  private readonly brass:PeriodicWave;
  private readonly drum:PeriodicWave;
  private readonly snare:PeriodicWave;
  private group?:Ensemble;
  private index=0;
  private next=0;

  constructor(ctx:AudioContext,output:GainNode){
    this.ctx=ctx;
    this.output=output;
    const wave=(partials:number[])=>ctx.createPeriodicWave(new Float32Array(partials.length),Float32Array.from(partials));
    this.strings=wave([0,1,.52,.29,.19,.105,.073,.045,.03,.018]);
    this.brass=wave([0,.84,1,.47,.23,.085,.035]);
    this.drum=wave([0,1,.14,.22,0,.06]);
    // Dense irregular partials above a low shell resonance. Pitch bends keep
    // the short wire rattle from forming a pitched buzz.
    this.snare=wave(Array.from({length:148},(_,i)=>
      i===7 ? 3 : i<14 ? 0 : Math.sin(i*i*3.74)*Math.min(1,86/i)));
  }

  update(ducked:boolean){
    const now=this.ctx.currentTime;
    if(!this.group){
      const bus=this.ctx.createGain();
      bus.gain.value=0;
      bus.connect(this.output);
      bus.gain.setTargetAtTime(ducked ? .24 : 1,now,.44);
      this.group={bus,voices:new Set(),ducked};
      this.next=now+.025;
    }
    if(this.group.ducked!==ducked){
      this.group.ducked=ducked;
      this.group.bus.gain.setTargetAtTime(ducked ? .24 : 1,now,ducked ? .07 : .55);
    }
    if(now+.16<this.next)return;
    // Recover from a suspended tab without replaying missed bars.
    const start=Math.max(now+.008,this.next);
    const i=this.index,level=dynamics[i>>2];
    this.index=(i+1)%bass.length;
    this.next=start+bar;
    const hz=(note:number)=>440*2**((note-69)/12);
    const low=hz(bass[i]);
    // Two players bowing slightly apart, with staggered releases.
    this.note(this.strings,start,low,.055*level,bar+.22,.22);
    if(i>=4 && i<28){
      this.note(this.strings,start+.012,low*2.005,.037*level,bar,.04,i>=16 && i<24 ? gallop : march);
    }else this.note(this.strings,start+.03,low*1.004,.036*level,bar+.12,.36);
    this.note(this.strings,start+.06,hz(viola[i]),.045*level,bar,.42);
    for(const [at,pitch,length] of horn[i]??[]){
      this.note(this.brass,start+at*eighth,hz(pitch),.061*level,length*eighth+.19,.14);
    }
    if(i<28){
      this.note(this.drum,start,65,.096*level,.68,.012);
      if(i%4!==3)this.note(this.drum,start+3*eighth+.018,79,.051*level,.47,.016);
      if(i>=4 && i%4!==3){
        const pickup=i%4===2;
        this.note(this.snare,start+(pickup ? 5 : 3)*eighth+.006,26,.038*level,.24,.004);
      }
    }
  }

  private note(wave:PeriodicWave,start:number,hz:number,volume:number,length:number,attack:number,strokes?:number[]){
    const group=this.group!,osc=this.ctx.createOscillator(),env=this.ctx.createGain();
    const voice={osc,env};
    group.voices.add(voice);
    osc.setPeriodicWave(wave);
    osc.connect(env).connect(group.bus);
    const end=start+length;
    env.gain.setValueAtTime(0,start);
    if(strokes){
      // Re-articulate one cello oscillator instead of allocating six voices.
      osc.frequency.setValueAtTime(hz,start);
      strokes.forEach((strength,index)=>{
        if(!strength)return;
        const at=start+index*eighth;
        if(index)env.gain.setValueAtTime(0,at);
        env.gain.linearRampToValueAtTime(volume*strength,at+attack);
        env.gain.linearRampToValueAtTime(0,at+.255);
      });
    }else if(wave===this.drum || wave===this.snare){
      env.gain.linearRampToValueAtTime(volume,start+attack);
      osc.frequency.setValueAtTime(hz*(wave===this.snare ? 1.36 : 1.72),start);
      osc.frequency.exponentialRampToValueAtTime(hz,start+.09);
      env.gain.exponentialRampToValueAtTime(.0001,end);
    }else{
      env.gain.linearRampToValueAtTime(volume,start+attack);
      osc.frequency.setValueAtTime(hz*.994,start);
      osc.frequency.linearRampToValueAtTime(hz,start+attack);
      env.gain.linearRampToValueAtTime(volume*.72,end-length*.28);
      env.gain.linearRampToValueAtTime(0,end);
    }
    osc.onended=()=>{
      osc.disconnect();
      env.disconnect();
      group.voices.delete(voice);
      if(group!==this.group && !group.voices.size)group.bus.disconnect();
    };
    osc.start(start);
    osc.stop(end);
  }

  stop(reset=false){
    if(reset)this.index=0;
    const group=this.group;
    if(!group)return;
    this.group=undefined;
    const now=this.ctx.currentTime;
    group.bus.gain.setTargetAtTime(0,now,.022);
    for(const {osc} of group.voices)osc.stop(now+.12);
    if(!group.voices.size || this.ctx.state!=='running')group.bus.disconnect();
  }
}
