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

// The lead is the sole referee. Delayed pose updates cannot undo a hit.
export class Duel {
  lead=100;
  rival=100;
  private damage={lead:0,rival:0};
  readonly hits={lead:0,rival:0};

  // Adjudicate the entire simulation step together, regardless of tracer order.
  queueShot(target:'lead'|'rival',amount:number,player=false){
    if(this.over || !Number.isFinite(amount) || amount<=0)return false;
    this.damage[target]+=amount;
    if(player)this.hits[target==='lead'?'rival':'lead']++;
    return true;
  }
  resolveShots(){
    if(!this.over){
      this.lead=Math.max(0,this.lead-this.damage.lead);
      this.rival=Math.max(0,this.rival-this.damage.rival);
    }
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
