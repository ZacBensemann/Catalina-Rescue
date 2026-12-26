import {Vector3} from 'three';
import type {EnemyUnit} from '../entities/MissionEntities';
import {bombFallTime,bombGravity,predictBoat} from './BombLead.ts';
import {torpedoArm,torpedoRange,torpedoSpeed,torpedoRadius,torpedoWarning} from './TorpedoRack.ts';

type Contact=Pick<EnemyUnit,'id'|'position'|'kind'|'hp'|'yaw'>;
type Project=(position:Vector3)=>{x:number,y:number,inFront:boolean};
type TorpedoMark={
  id:string;
  x:number;y:number;         // Boat at the end of the predicted run
  fromX:number;fromY:number; // Boat now
  aimX:number;aimY:number;   // Current course at the same range
  seconds:number;miss:number;aligned:boolean;
};
export type TorpedoCue={warning:string,lead?:TorpedoMark};

// Match the game's two phases: inherited horizontal motion until splash,
// then a fixed-speed wake. Patrols are slower than the wake, so their
// remaining radial distance decreases throughout the armed part of the run.
function crossing(p:Vector3,boat:Contact,fall:number,air:number){
  const remaining=(run:number)=>{
    const future=predictBoat(boat,fall+run/torpedoSpeed);
    return Math.hypot(future.x-p.x,future.z-p.z)-air-run;
  };
  let lo=torpedoArm,hi=torpedoRange;
  // Contact with the hull before arming ends a run even when its centre
  // would have been reached after the minimum distance.
  if(remaining(lo)<torpedoRadius || remaining(hi)>0)return;
  // Sub-decimetre resolution across the entire simulated range.
  for(let i=0;i<14;i++){
    const mid=(lo+hi)/2;
    if(remaining(mid)>0)lo=mid;
    else hi=mid;
  }
  return (lo+hi)/2;
}

/** Project one pair of matching marks in normalised screen coordinates.
 * Release feedback is independent of the player's optional naval lead aid. */
export function torpedoCue(p:Vector3,v:Vector3,contacts:readonly Contact[],enabled:boolean,
  project:Project,ground:(x:number,z:number)=>number):TorpedoCue{
  const warning=torpedoWarning(p,v);
  if(warning || !enabled)return {warning};
  const speed=Math.hypot(v.x,v.z),fx=v.x/speed,fz=v.z/speed;
  const fall=bombFallTime(p,v),air=fall*speed;
  let lead:TorpedoMark|undefined,bestRange=0;
  for(const boat of contacts){
    if(boat.kind!=='gunboat' || boat.hp<=0)continue;
    const run=crossing(p,boat,fall,air);
    if(run===undefined)continue;
    const seconds=fall+run/torpedoSpeed;
    const future=predictBoat(boat,seconds);
    if((future.x-p.x)*fx+(future.z-p.z)*fz<=0)continue;
    const range=air+run,ax=p.x+fx*range,az=p.z+fz*range;
    const miss=Math.hypot(ax-future.x,az-future.z);
    if(lead && miss>=lead.miss)continue;
    const from=project(boat.position);
    const to=project(new Vector3(future.x,0,future.z));
    const aim=project(new Vector3(ax,0,az));
    if(!from.inFront || !to.inFront || !aim.inFront)continue;
    bestRange=range;
    lead={id:boat.id,x:to.x,y:to.y,fromX:from.x,fromY:from.y,
      aimX:aim.x,aimY:aim.y,seconds,miss,aligned:miss<=torpedoRadius};
  }
  if(!lead)return {warning};
  // A headland can hide below the reticle. Check the current course once
  // for the chosen boat, including the falling segment above the shore.
  const steps=Math.ceil(bestRange/5);
  for(let i=1;i<=steps;i++){
    const d=bestRange*i/steps;
    const t=d/speed;
    const y=d<air?p.y+v.y*t-.5*bombGravity*t*t:0;
    if(ground(p.x+fx*d,p.z+fz*d)>=y){
      return {warning:'Land ahead',lead:{...lead,aligned:false}};
    }
  }
  return {warning,lead};
}
