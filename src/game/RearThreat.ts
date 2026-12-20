import {Vector3} from 'three';
import type {Arena} from './Arena';

/** Select one pursuing aircraft from the same visible poses as the gun sight.
 * Heading is FlightDynamics.getHeadingRad(): north is -Z, east is -PI/2. */
export class RearThreat {
  private readonly offset=new Vector3();
  private readonly nose=new Vector3();
  private previous?:{arena:string;pilotLife:number;id:string;life:number;clock:number};

  update(arena:Arena,position:Vector3,heading:number){
    const own=arena.own, state=arena.state;
    const last=this.previous;
    this.previous=undefined;
    if(!own || !own.hp || own.bailed || state.winner || !Number.isFinite(heading))return;
    const sin=Math.sin(heading),cos=Math.cos(heading);
    let best=Infinity,range=0,altitude=0,hour=0;
    let target:typeof state.rows[number]|undefined;
    for(const row of state.rows){
      if(!row.hp || !row.pose || row.bailed || row.id===own.id || (own.team && own.team===row.team))continue;
      const motion=arena.motionFor(row.id);
      // Suppressed contacts have no visible pose. Stale or moored aircraft
      // have no useful forward speed even if their nose happens to face us.
      if(!motion)continue;
      const held=last && last.arena===state.id && last.pilotLife===own.life &&
        last.id===row.id && last.life===row.life;
      const delta=this.offset.subVectors(motion.position,position);
      const distance=delta.length();
      if(!(distance>0 && distance<=(held?650:600)))continue;
      const aft=(delta.x*sin+delta.z*cos)/distance;
      if(aft<(held ? .39 : .5))continue;
      const aim=-this.nose.set(0,0,-1).applyQuaternion(motion.quaternion).dot(delta)/distance;
      if(!(aim>=(held ? .62 : Math.SQRT1_2) && -motion.velocity.dot(delta)>=12*distance))continue;
      // A lined-up gunner can outweigh a closer, oblique pass. The current
      // pursuer retains a small lead to avoid swapping at every packet.
      const score=(distance+400*(1-aim)+110*(1-aft))*(held ? .85 : 1);
      if(score>best || (score===best && target && row.slot>=target.slot))continue;
      best=score;
      target=row;
      range=distance;
      altitude=delta.y;
      const right=delta.x*cos-delta.z*sin;
      const bearing=6-Math.atan2(right,aft*distance)*6/Math.PI;
      hour=held && Math.abs(bearing-last.clock)<.6 ? last.clock : Math.round(bearing);
    }
    if(!target)return;
    const {id,life,slot}=target;
    this.previous={arena:state.id,pilotLife:own.life,id,life,clock:hour};
    return {id,slot,clock:hour,altitude,distance:range};
  }
}
