import {SampledScore} from './SampledScore.ts';

// Never decode an entire soundtrack. The second slot is either a preloaded
// successor or a fading predecessor. The current sample loops if a download
// stalls, and no promise completion or timer can start playback on its own.
export class BattlePlaylist {
  private readonly ctx:AudioContext;
  private readonly output:GainNode;
  private readonly urls:readonly string[];
  private readonly failed=new Set<number>();
  private current?:SampledScore;
  private index=0;
  private next?:SampledScore;
  private nextIndex=0;
  private tail?:SampledScore;
  private tailEnd=0;
  private started?:number;
  private offset=0;

  constructor(ctx:AudioContext,output:GainNode,urls:readonly string[]){
    this.ctx=ctx;
    this.output=output;
    this.urls=urls;
  }

  private successor(){
    for(let i=1;i<this.urls.length;i++){
      const index=(this.index+i)%this.urls.length;
      if(!this.failed.has(index))return index;
    }
    return -1;
  }

  update(ducked=false):boolean{
    if(this.ctx.state!=='running' || this.failed.size===this.urls.length)return false;
    const now=this.ctx.currentTime;
    if(this.tail && now>=this.tailEnd){
      this.tail.stop(0);
      this.tail=undefined;
    }
    this.current??=new SampledScore(this.ctx,this.output,this.urls[this.index],false);
    if(!this.current.update(ducked,this.offset)){
      if(this.current.failed){
        this.failed.add(this.index);
        this.index=Math.max(0,this.successor());
        this.current=undefined;
      }
      return false;
    }
    this.started??=now-this.offset;
    const duration=this.current.duration;
    const remaining=duration-(now-this.started);
    if(this.tail || remaining>Math.min(10,duration*.5))return true;
    if(this.next?.failed){
      this.failed.add(this.nextIndex);
      this.next=undefined;
    }
    if(!this.next){
      this.nextIndex=this.successor();
      if(this.nextIndex<0)return true;
      this.next=new SampledScore(this.ctx,this.output,this.urls[this.nextIndex],false);
      this.next.prepare();
    }
    const fade=Math.min(.45,duration*.25);
    if(remaining>fade || !this.next.ready)return true;
    if(!this.next.update(ducked))return true;
    this.current.stop(fade);
    this.tail=this.current;
    this.tailEnd=now+fade;
    this.current=this.next;
    this.index=this.nextIndex;
    this.next=undefined;
    this.started=now;
    this.offset=0;
    return true;
  }

  stop(reset=false){
    this.tail?.stop(0);
    this.tail=undefined;
    if(this.started!==undefined && this.current){
      this.offset=(this.ctx.currentTime-this.started)%this.current.duration;
    }
    this.started=undefined;
    this.current?.stop(reset ? 0 : .18);
    if(reset){
      this.offset=0;
      this.failed.clear();
      if(this.current?.failed)this.current=undefined;
      if(this.next?.failed)this.next=undefined;
    }
  }
}
