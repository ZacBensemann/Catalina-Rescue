import {Quaternion,Vector3} from 'three';
import type {ShipPose,Vec3} from '../net/MultiplayerProtocol';

// Fill opposite pairs, then bisect the gaps. Late joins leave existing
// headings unchanged and all 16 slots have at least 179 m of separation.
const sectors=[0,8,4,12,2,10,6,14,1,9,5,13,3,11,7,15];
export function arenaPosition(slot:number){
  const heading=sectors[slot]*Math.PI/8;
  return {pos:new Vector3(460*Math.sin(heading),550,460*Math.cos(heading)),heading};
}

/** Spawn level in an outside echelon, away from the AI escort slots.
 *  Use ground track so a rolling/inverted lead cannot put a joiner underwater. */
export function joinPosition(lead:ShipPose,slot:number,terrain:(x:number,z:number)=>number,nearby:Vec3[]){
  const axis=new Vector3(lead.vel.x,0,lead.vel.z);
  if(axis.lengthSq()<4){
    axis.set(0,0,-1).applyQuaternion(new Quaternion().copy(lead.quat)).setY(0);
    if(axis.lengthSq()<.001)axis.set(0,0,-1);
  }
  axis.normalize();
  const right=new Vector3(-axis.z,0,axis.x);
  const rank=Math.floor(slot/2);
  const pos=new Vector3().copy(lead.pos)
    .addScaledVector(axis,-(110+rank*45))
    .addScaledVector(right,(slot%2?-1:1)*(63+rank*48));
  pos.y=Math.max(75,pos.y+24+rank*9);
  // Clear both tips and the first few seconds of the flight path.
  for(let ahead=0;ahead<=240;ahead+=12){
    for(const side of [-17,0,17]){
      const h=terrain(pos.x+axis.x*ahead+right.x*side,pos.z+axis.z*ahead+right.z*side);
      pos.y=Math.max(pos.y,h+50);
    }
  }
  while(nearby.some(p=>pos.distanceToSquared(p)<45*45))pos.y+=48;
  const speed=Math.min(78,Math.max(56,Math.hypot(lead.vel.x,lead.vel.z)));
  return {pos,heading:Math.atan2(-axis.x,-axis.z),velocity:axis.multiplyScalar(speed)};
}
