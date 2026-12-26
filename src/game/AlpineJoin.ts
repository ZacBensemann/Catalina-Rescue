import {Quaternion,Vector3} from 'three';
import type {Vec3,WorldSnapshot} from '../net/MultiplayerProtocol';
import type {FlightDynamics} from '../physics/FlightDynamics';
import {queenstownCourse,queenstownRunway,queenstownStrip} from '../world/QueenstownGrid.ts';
import {wanakaCourse,wanakaRunway,wanakaStrip} from '../world/WanakaGrid.ts';
import {milfordCourse,milfordRunway,milfordStrip} from '../world/MilfordGrid.ts';

const front=-190;
const wanakaFront=-160;
// Freeze this at launch. Reserve two spare stations when possible and
// keep most of the short runway available to smaller groups.
export function milfordQueue(wingCount:number){
  return Number.isFinite(wingCount)?Math.max(5,Math.min(15,Math.floor(wingCount)+2)):15;
}
function reservedSeats(queue:unknown){
  return typeof queue==='number' && Number.isInteger(queue) && queue>=5 && queue<=15?queue:15;
}
export function alpineLeadStart(wanaka=false,milford=false,queue=15){
  if(milford)return {position:milfordRunway(0,-373+22*reservedSeats(queue),4.5),heading:milfordCourse};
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
  const milford=world.extra?.milford===true;
  const wanaka=!milford && world.extra?.wanaka===true;
  const strip=milford?milfordStrip(pos.x,pos.z):wanaka?wanakaStrip(pos.x,pos.z):queenstownStrip(pos.x,pos.z);
  if((alpineStart==='cold'||alpineStart==='runway') && strip.sealed && pos.y<=(milford?7:wanaka?75:51)){
    // NZWF's shorter strip needs a single straight line. Even a 20 m
    // Catalina has room nose to tail, and the lead has 760 m to rotate.
    // On NZMF's 767 m strip, leave 426 m ahead for the Mitchell and
    // 10.5 m behind the last centre point for a Catalina's tail.
    const clearanceSq=milford?21**2:wanaka?26**2:40**2;
    // A newly promoted lead can still be parked at a wing station. Shift
    // all slot indices together to start behind it, never ahead of it.
    const seats=milford?Math.min(reservedSeats(world.extra?.milfordQueue),
      Math.floor((strip.along+373-21)/22)+1):15;
    // Overflow can arrive before the first wing snapshots. Never reuse
    // a reserved station merely because its owner hasn't transmitted yet.
    // After a departure the list of pilots compacts, but parked aircraft
    // don't move. Two new clients may see the same gap before either sends
    // a pose. Keep their assigned stations unless only one pilot is missing.
    const tries=milford && traffic.length<seats-1?1:seats;
    for(let n=0;slot<seats && n<tries;n++){
      const seat=(slot+n)%seats;
      const along=-373+22*(seats-seat-1);
      if(milford && along>strip.along-21)continue;
      const p=milford?milfordRunway(0,along,4.5):
        wanaka?wanakaRunway(0,wanakaFront-28*(seat+1),72.5):
        queenstownRunway(seat%2?-3:3,front-46*(seat+1),48.5);
      if(p.distanceToSquared(pos)<clearanceSq || traffic.some(q=>p.distanceToSquared(q)<clearanceSq))continue;
      f.configureLand(model,alpineStart,p,milford?milfordCourse:wanaka?wanakaCourse:queenstownCourse);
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
  // Milford's arrival heads opposite takeoff. Two narrow files keep rear
  // arrivals on the open-water glide path instead of high over the cliffs.
  const approach=!world.extra?.fjord && alpineStart==='air' && !alpineSpawn && Math.abs(strip.cross)<350 &&
    (milford?strip.along>800 && direction.x*Math.sin(milfordCourse)+direction.z*Math.cos(milfordCourse)>0:strip.along< -800);
  const final=milford && approach;
  const trail=final?135+90*rank:125+60*rank;
  p.addScaledVector(direction,-trail).addScaledVector(right,(slot%2?-1:1)*(final?45:80+48*rank));
  p.y+=final?trail*.058:24+rank*8;
  // Check both wingtips and the fuselage beyond the initial climb-out.
  for(let d=0;d<=1000;d+=20)for(let side=-18;side<=18;side+=18){
    const x=p.x+d*direction.x+side*right.x,z=p.z+d*direction.z+side*right.z;
    // A null sample can mean either lake. Assume Hāwea if its mask is unavailable.
    const h=terrain(x,z)??(wanaka?(water?.(x,z)??65):0);
    p.y=Math.max(p.y,Math.max(0,h)+110);
  }
  while(p.distanceToSquared(pos)<65**2 || traffic.some(q=>p.distanceToSquared(q)<65**2))p.y+=70;
  f.configureLand(model,'air',p,Math.atan2(-direction.x,-direction.z),approach);
  return 'air';
}
