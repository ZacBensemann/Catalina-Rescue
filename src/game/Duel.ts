import {Vector3} from 'three';

// One pass through the segment, including the previous frame's endpoint.
const offset=new Vector3();
export function crossedHull(end:Vector3,velocity:Vector3,dt:number,centre:Vector3){
  const length=velocity.lengthSq();
  offset.subVectors(centre,end);
  const t=length ? Math.max(-dt,Math.min(0,offset.dot(velocity)/length)) : 0;
  return offset.addScaledVector(velocity,-t).lengthSq()<=9**2;
}

// The lead is the sole referee. Delayed pose updates cannot undo a hit.
export class Duel {
  lead=100;
  rival=100;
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
