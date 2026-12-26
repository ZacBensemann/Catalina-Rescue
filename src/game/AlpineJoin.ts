import {Quaternion,Vector3} from 'three';
import type {Vec3,WorldSnapshot} from '../net/MultiplayerProtocol';
import type {FlightDynamics} from '../physics/FlightDynamics';
import {queenstownCourse,queenstownRunway,queenstownStrip} from '../world/QueenstownGrid.ts';
import {wanakaCourse,wanakaRunway,wanakaStrip} from '../world/WanakaGrid.ts';

const front=-190;
const wanakaFront=-160;
export function alpineLeadStart(wanaka=false){
  if(wanaka)return {position:wanakaRunway(0,wanakaFront,72.5),heading:wanakaCourse};
  return {position:queenstownRunway(0,front,48.5),heading:queenstownCourse};
}

/** The same seats line up in the same order even before traffic arrives.
 * Use absolute runway stations so a rolling lead never moves the queue. */
export function alpineJoin(f:FlightDynamics,world:WorldSnapshot,slot:number,
    terrain:(x:number,z:number)=>number|null,traffic:readonly Vec3[]=[],
    water?:(x:number,z:number)=>number):'cold'|'runway'|'air'{
  const {pos,vel,quat}=world.ship;
  const {alpineModel,alpineStart,alpineSpawn}=world.extra??{};
  const model=alpineModel==='mitchell'||alpineModel==='catalina'||alpineModel==='spitfire'||
    alpineModel==='corsair'||alpineModel==='mustang'||alpineModel==='zero'?alpineModel:'cessna';
  const wanaka=world.extra?.wanaka===true;
  const strip=wanaka?wanakaStrip(pos.x,pos.z):queenstownStrip(pos.x,pos.z);
  if((alpineStart==='cold'||alpineStart==='runway') && strip.sealed && pos.y<=(wanaka?75:51)){
    // NZWF's shorter strip needs a single straight line. Even a 20 m
    // Catalina has room nose to tail, and the lead has 760 m to rotate.
    const clearanceSq=wanaka?26**2:40**2;
    for(let n=0;n<15;n++){
      const seat=(slot+n)%15;
      const p=wanaka?wanakaRunway(0,wanakaFront-28*(seat+1),72.5):
        queenstownRunway(seat%2?-3:3,front-46*(seat+1),48.5);
      if(p.distanceToSquared(pos)<clearanceSq || traffic.some(q=>p.distanceToSquared(q)<clearanceSq))continue;
      f.configureLand(model,alpineStart,p,wanaka?wanakaCourse:queenstownCourse);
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
    const x=p.x+d*direction.x+side*right.x,z=p.z+d*direction.z+side*right.z;
    // A null sample can mean either lake. Assume Hāwea if its mask is unavailable.
    const h=terrain(x,z)??(wanaka?(water?.(x,z)??65):0);
    p.y=Math.max(p.y,Math.max(0,h)+110);
  }
  while(p.distanceToSquared(pos)<65**2 || traffic.some(q=>p.distanceToSquared(q)<65**2))p.y+=70;
  const approach=alpineStart==='air' && !alpineSpawn && Math.abs(strip.cross)<350 && strip.along< -800;
  f.configureLand(model,'air',p,Math.atan2(-direction.x,-direction.z),approach);
  return 'air';
}
