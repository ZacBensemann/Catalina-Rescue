import {Quaternion,Vector3} from 'three';
import type {Vec3,WorldSnapshot} from '../net/MultiplayerProtocol';
import type {FlightDynamics} from '../physics/FlightDynamics';
import {queenstownCourse,queenstownRunway,queenstownStrip} from '../world/QueenstownGrid.ts';

const front=-190;
export function alpineLeadStart(){
  return {position:queenstownRunway(0,front,48.5),heading:queenstownCourse};
}

/** The same seats line up in the same order even before traffic arrives.
 * Use absolute runway stations so a rolling lead never moves the queue. */
export function alpineJoin(f:FlightDynamics,world:WorldSnapshot,slot:number,
    terrain:(x:number,z:number)=>number|null,traffic:readonly Vec3[]=[]):'cold'|'runway'|'air'{
  const {pos,vel,quat}=world.ship;
  const {alpineModel,alpineStart,alpineSpawn}=world.extra??{};
  const model=alpineModel==='mitchell'||alpineModel==='catalina'||alpineModel==='spitfire'||
    alpineModel==='corsair'||alpineModel==='mustang'||alpineModel==='zero'?alpineModel:'cessna';
  const strip=queenstownStrip(pos.x,pos.z);
  if((alpineStart==='cold'||alpineStart==='runway') && strip.sealed && pos.y<=51){
    // 46 m spacing and 3 m stagger keep even a Catalina's wingtips over
    // pavement. The last station is 65 m inside the threshold.
    for(let n=0;n<15;n++){
      const seat=(slot+n)%15;
      const p=queenstownRunway(seat%2?-3:3,front-46*(seat+1),48.5);
      if(p.distanceToSquared(pos)<40**2 || traffic.some(q=>p.distanceToSquared(q)<40**2))continue;
      f.configureLand(model,alpineStart,p,queenstownCourse);
      return alpineStart;
    }
  }

  // Join on ground track, never inherit the lead's bank or dive. Near the
  // map edge, turn back inland with room for the entire trailing formation.
  const direction=new Vector3(vel.x,0,vel.z);
  if(direction.lengthSq()<4){
    direction.set(0,0,-1).applyQuaternion(new Quaternion().copy(quat)).setY(0);
    if(direction.lengthSq()<.001)direction.set(0,0,-1);
  }
  const p=new Vector3().copy(pos);
  if(Math.abs(p.x)>22100 || p.z< -38100 || p.z>22100){
    p.x=Math.max(-22100,Math.min(22100,p.x));
    p.z=Math.max(-38100,Math.min(22100,p.z));
    direction.set(-p.x,0,-p.z);
  }
  direction.normalize();
  const right=new Vector3(-direction.z,0,direction.x);
  const rank=Math.floor(slot/2);
  p.addScaledVector(direction,-125-60*rank).addScaledVector(right,(slot%2?-1:1)*(80+48*rank));
  p.y+=24+rank*8;
  // Check both wingtips and the fuselage beyond the initial climb-out.
  for(let d=0;d<=1000;d+=20)for(let side=-18;side<=18;side+=18){
    const h=terrain(p.x+d*direction.x+side*right.x,p.z+d*direction.z+side*right.z);
    p.y=Math.max(p.y,Math.max(0,h??0)+110);
  }
  while(p.distanceToSquared(pos)<65**2 || traffic.some(q=>p.distanceToSquared(q)<65**2))p.y+=70;
  const approach=alpineStart==='air' && !alpineSpawn && Math.abs(strip.cross)<350 && strip.along< -800;
  f.configureLand(model,'air',p,Math.atan2(-direction.x,-direction.z),approach);
  return 'air';
}
