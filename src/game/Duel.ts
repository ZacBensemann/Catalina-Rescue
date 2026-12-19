import {Box3,Quaternion,Ray,Vector3} from 'three';
import type {PilotInput} from '../types';

type Section='left'|'right'|'tail'|'hull';
const boxes:[Section,Box3][]=[
  ['tail',new Box3(new Vector3(-5.2,1.1,6),new Vector3(5.2,6,9.6))],
  ['left',new Box3(new Vector3(-13.9,1,-4),new Vector3(-3.2,5.5,1.6))],
  ['right',new Box3(new Vector3(3.2,1,-4),new Vector3(13.9,5.5,1.6))],
  ['hull',new Box3(new Vector3(-3.2,-5,-9.5),new Vector3(3.2,4.3,9.5))]
];
const trace=new Ray(),inv=new Quaternion(),point=new Vector3();

// Transform a moving projectile segment into aircraft space. The generous
// centre box absorbs small pose interpolation errors, but wingtips now count.
export function hitSection(end:Vector3,velocity:Vector3,dt:number,centre:Vector3,motion:Vector3,q:Quaternion):Section|undefined{
  if(!crossedHull(end,velocity,dt,centre,motion,16))return;
  inv.copy(q).invert();
  trace.direction.subVectors(velocity,motion).applyQuaternion(inv);
  trace.origin.subVectors(end,centre).applyQuaternion(inv).addScaledVector(trace.direction,-dt);
  const length=trace.direction.length()*dt;
  trace.direction.normalize();
  let nearest=length*length,part:Section|undefined;
  for(const [section,box] of boxes){
    if(box.containsPoint(trace.origin))return section;
    if(trace.intersectBox(box,point)){
      const distance=trace.origin.distanceToSquared(point);
      if(distance<=nearest){nearest=distance;part=section;}
    }
  }
  return part;
}

export class SurfaceDamage {
  left=0;
  right=0;
  tail=0;

  strike(part:Section,amount:number){
    if(part!=='hull')this[part]=Math.min(100,this[part]+amount);
  }

  get fracture(){
    // Equal hits must still detach a damaged part. Keep ties deterministic
    // for the remote pilot, who receives totals rather than individual shots.
    if(this.tail && this.tail>=Math.max(this.left,this.right))return 2;
    return this.left>0 && this.left>=this.right ? -1 : this.right ? 1 : 0;
  }

  get warning(){
    if(!this.left&&!this.right&&!this.tail)return '';
    const wing=this.left && this.right?'WINGS':this.left?'L WING':'R WING';
    return (this.left||this.right?wing+(this.tail?' + ':''):'')+(this.tail?'TAIL':'')+' DAMAGED';
  }

  controls(input:PilotInput):PilotInput{
    if(!this.left&&!this.right&&!this.tail)return input;
    const roll=input.roll*(1-.003*(this.left+this.right))+.0025*(this.right-this.left);
    return {...input,roll:Math.max(-1,Math.min(1,roll)),pitch:input.pitch*(1-.005*this.tail),yaw:input.yaw*(1-.006*this.tail)};
  }

  wire(){return [this.left,this.right,this.tail];}
  sync(data:unknown){
    if(!Array.isArray(data)||data.length!==3||!data.every(v=>Number.isFinite(v)&&v>=0&&v<=100))return;
    // Repairs are disabled in duels. A delayed packet must not restore controls.
    this.left=Math.max(this.left,data[0]);
    this.right=Math.max(this.right,data[1]);
    this.tail=Math.max(this.tail,data[2]);
  }
}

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
  readonly surfaces={lead:new SurfaceDamage(),rival:new SurfaceDamage()};
  readonly kills={lead:0,rival:0};
  readonly hits={lead:0,rival:0};

  // Adjudicate the entire simulation step together, regardless of tracer order.
  queueShot(target:'lead'|'rival',amount:number,player=false,part:Section='hull'){
    if(this.over || !Number.isFinite(amount) || amount<=0)return false;
    this.damage[target]+=amount;
    this.surfaces[target].strike(part,amount);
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
