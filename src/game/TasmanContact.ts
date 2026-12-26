import type {WingmanState} from '../net/MultiplayerProtocol';
import type {TasmanRescueStatus} from './TasmanRescue';

export type RescueOrder={flightId:number,slot:number,air:boolean,status:TasmanRescueStatus,x?:number,z?:number};
export const raftX=5600,raftZ=-1200;
export function rescueStart(slot:number,air:boolean,x=raftX,z=raftZ){
  const heading=slot*Math.PI*2/15;
  const range=air?2000:145;
  return {heading,x:x+range*Math.sin(heading),y:air?145:2.15,z:z+range*Math.cos(heading)};
}

export function readRescueOrder(raw:unknown):RescueOrder|undefined{
  const order=raw as RescueOrder;
  const s=order?.status;
  if(!s || !Number.isSafeInteger(order.flightId)||order.flightId<1||
     !Number.isInteger(order.slot)||order.slot<0||order.slot>=15||typeof order.air!=='boolean'||
     !['signal','approach','flare','pickup','saved','lost'].includes(s.phase)||
     !Number.isFinite(s.seconds)||s.seconds<0||s.seconds>180||
     !Number.isFinite(s.distance)||s.distance<0||s.distance>99999||
     !Number.isFinite(s.progress)||s.progress<0||s.progress>1||
     (s.rescuer!==undefined && (typeof s.rescuer!=='string'||s.rescuer.length>48))||
     (s.rescuerId!==undefined && (typeof s.rescuerId!=='string'||s.rescuerId.length>64))||
     (s.speedKnots!==undefined && (!Number.isFinite(s.speedKnots)||s.speedKnots<0||s.speedKnots>2000))||
     (s.human!==undefined && typeof s.human!=='boolean')||
     (s.hold!==undefined && (!Number.isFinite(s.hold)||s.hold<0||s.hold>3)))return;
  // Legacy orders omit both coordinates. A moving rescue needs the full
  // position so a missing axis cannot silently shift the pickup site.
  const {x,z}=order;
  if(x!==undefined || z!==undefined){
    if(typeof x!=='number'||typeof z!=='number'||!Number.isFinite(x)||!Number.isFinite(z)||
       Math.hypot(x-raftX,z-raftZ)>1800)return;
  }
  return order;
}

export function rescueContact(w:WingmanState,flightId:number,x=raftX,z=raftZ){
  if(w.flightId!==flightId||w.airframe!=='rescue'||w.name!=='tasman'||!(w.pose.hull>0))return;
  const {pos,vel,quat}=w.pose;
  if(![pos.x,pos.y,pos.z,vel.x,vel.y,vel.z,quat.x,quat.y,quat.z,quat.w,w.pose.throttle].every(Number.isFinite))return;
  const distance=Math.hypot(pos.x-x,pos.z-z,pos.y-2.15);
  const speed=Math.hypot(vel.x,vel.z);
  const wet=w.onWater===true && Math.abs(pos.y-2.15)<3 && Math.abs(vel.y)<=4 && 1-2*(quat.x**2+quat.z**2)>.8;
  return {id:w.id,distance,speed,wet};
}

// A low flypast must not displace a pilot already boarding survivors.
export function pickupRank(c:{distance:number,speed:number,wet:boolean}){
  return c.wet && c.speed<=12 && c.distance<=60 ? c.distance-100 : c.distance;
}
