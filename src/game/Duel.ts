import {Vector3} from 'three';

// One pass through the segment, including the previous frame's endpoint.
const offset=new Vector3(),relative=new Vector3();
export function crossedHull(end:Vector3,velocity:Vector3,dt:number,centre:Vector3,
                            motion?:{x:number,y:number,z:number},radius=9){
  // Sweep in the target's frame, including a crossing between rendered poses.
  relative.copy(velocity);
  if(motion)relative.sub(motion);
  const length=relative.lengthSq();
  offset.subVectors(centre,end);
  const t=length ? Math.max(-dt,Math.min(0,offset.dot(relative)/length)) : 0;
  return offset.addScaledVector(relative,-t).lengthSq()<=radius*radius;
}

// Keep round results separate from the disposable aircraft and shot state.
export class DuelSeries {
  lead=0;
  rival=0;
  leadKills=0;
  rivalKills=0;
  round=1;
  seconds=0;
  private nextAt=0;
  private resolved=false;
  get complete(){return this.lead===3 || this.rival===3;}

  finish(now:number,leadWon:boolean,draw:boolean,kills={lead:0,rival:0}){
    if(this.resolved || this.complete)return;
    this.resolved=true;
    this.leadKills+=kills.lead;
    this.rivalKills+=kills.rival;
    if(!draw)this[leadWon?'lead':'rival']++;
    if(!this.complete){
      this.nextAt=now+5000;
      this.seconds=5;
    }
  }

  advance(now:number,ready:boolean){
    if(!this.resolved || this.complete)return false;
    this.seconds=Math.max(0,Math.ceil((this.nextAt-now)/1000));
    if(this.seconds || !ready)return false;
    this.round++;
    this.resolved=false;
    return true;
  }

  wire(){return [this.lead,this.rival,this.round,this.seconds,this.leadKills,this.rivalKills];}

  sync(data:unknown){
    if(!Array.isArray(data) || data.length!==6 || !data.every(Number.isSafeInteger))return;
    const [lead,rival,round,seconds,leadKills,rivalKills]=data;
    if(leadKills<0 || rivalKills<0 || leadKills>round || rivalKills>round)return;
    if(lead<0 || rival<0 || lead>3 || rival>3 || round<1 || seconds<0 || seconds>5)return;
    this.leadKills=leadKills;this.rivalKills=rivalKills;
    this.lead=lead;this.rival=rival;this.round=round;this.seconds=seconds;
  }
}

// The lead is the sole referee. Delayed pose updates cannot undo a hit.
export class Duel {
  lead=100;
  rival=100;
  private damage={lead:0,rival:0};
  private playerDamage={lead:0,rival:0};
  readonly kills={lead:0,rival:0};
  readonly hits={lead:0,rival:0};

  // Adjudicate the entire simulation step together, regardless of tracer order.
  queueShot(target:'lead'|'rival',amount:number,player=false){
    if(this.over || !Number.isFinite(amount) || amount<=0)return false;
    this.damage[target]+=amount;
    if(player){
      this.hits[target==='lead'?'rival':'lead']++;
      this.playerDamage[target]+=amount;
    }
    return true;
  }
  resolveShots(){
    if(!this.over){
      // Award a gun kill only when player damage was needed for a lethal step.
      for(const side of ['lead','rival'] as const){
        if(this.damage[side]>=this[side] && this.damage[side]-this.playerDamage[side]<this[side])
          this.kills[side==='lead'?'rival':'lead']=1;
      }
      this.lead=Math.max(0,this.lead-this.damage.lead);
      this.rival=Math.max(0,this.rival-this.damage.rival);
    }
    this.playerDamage.lead=this.playerDamage.rival=0;
    this.damage.lead=this.damage.rival=0;
  }

  interruption?: 'cancelled' | 'forfeit';
  get draw(){return this.lead===0 && this.rival===0;}
  // A collision is one event. Neither pilot gets priority from contact iteration order.
  collide(){
    if(this.over)return;
    this.lead=Math.max(0,this.lead-20);
    this.rival=Math.max(0,this.rival-20);
  }
  get over(){return !!this.interruption || this.lead<=0 || this.rival<=0;}
  hit(side:'lead'|'rival',amount:number){
    if(this.over || !Number.isFinite(amount) || amount<=0)return false;
    this[side]=Math.max(0,this[side]-amount);
    return true;
  }
}
