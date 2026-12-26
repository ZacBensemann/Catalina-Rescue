import {Vector3} from 'three';
import type {Difficulty} from '../types';

export const tagRadius=150, arenaRadius=2000, arenaCeiling=1200, tagTime=2;
const cooldown=4;
const roundSeconds=180;
const reconnectSeconds=20;
const clamp=(n:number,bound:number)=>Math.max(-bound,Math.min(bound,n));

export type TagPose={id:string,position:Vector3,velocity:Vector3};
export type TagRow={id:string,points:number,tags:number,penalty:number};
export type TagFrame={
  time:number,it:string,target:string,hold:number,grace:number,waiting:number,rows:TagRow[]
};

// Straddle two headlands on the western approach to Glendhu Bay. Keep
// aircraft, terrain samples and network poses in the NZWF world frame.
const bayX=-14400,bayZ=-8750,bayCourse=114*Math.PI/180;
export const wanakaTagCenter={x:bayX,z:bayZ} as const;
export function tagDistance(p:{x:number,z:number},wanaka=false){
  return wanaka?Math.hypot(p.x-bayX,p.z-bayZ):Math.hypot(p.x,p.z);
}
export function outside(p:{x:number,y:number,z:number},wanaka=false){
  return tagDistance(p,wanaka)>arenaRadius || p.y>arenaCeiling;
}

// Face out along the reciprocal of runway 05, through the Frankton Arm.
// All positions (including scoring) stay in metres above the lake datum.
const lakeCourse=102*Math.PI/180;
function valleyEntry(x:number,z:number,y:number,height:(x:number,z:number)=>number,wanaka=false){
  const course=wanaka?bayCourse:lakeCourse;
  const c=Math.cos(course),s=Math.sin(course);
  const pos=new Vector3(x*c+z*s+(wanaka?bayX:0),y,z*c-x*s+(wanaka?bayZ:0));
  for(let d=0;d<=720;d+=40){
    pos.y=Math.max(pos.y,height(pos.x-d*s,pos.z-d*c)+120);
  }
  return pos;
}

export function queenstownTagStart(height:(x:number,z:number)=>number){
  return {pos:valleyEntry(0,130,245,height),heading:lakeCourse};
}

export function wanakaTagStart(height:(x:number,z:number)=>number){
  return {pos:valleyEntry(0,130,195,height,true),heading:bayCourse};
}

/** Rejoin pointing towards the field. Each of the 16 sectors is more than
 * 250 m from the adjacent sectors, so a peer cannot occupy two starts. */
export function tagReentry(slot:number,height:(x:number,z:number)=>number,
    traffic:readonly {x:number,y:number,z:number}[]=[],wanaka=false){
  const pos=new Vector3();
  let heading=0;
  for(let n=0;n<16;n++){
    heading=(slot+n)*Math.PI/8;
    pos.set(650*Math.sin(heading),420,650*Math.cos(heading));
    const x=wanaka?bayX:0,z=wanaka?bayZ:0;
    for(let k=0;k<=10;k++)pos.y=Math.max(pos.y,height(x+pos.x*(1-k/10),z+pos.z*(1-k/10))+100);
    pos.x+=x;
    pos.z+=z;
    if(!traffic.some(p=>pos.distanceToSquared(p)<120*120))break;
  }
  return {pos,heading};
}

// Keep the lower rail above trees and rooftops on the Motueka side of
// the field. Its horizontal footprint remains the exact scoring radius.
export function tagBoundary(height?:(x:number,z:number)=>number,wanaka=false){
  const points:Vector3[]=[];
  const cx=wanaka?bayX:0,cz=wanaka?bayZ:0;
  for(let n=0;n<120;n++){
    const a=n*Math.PI/60;
    const x=cx+arenaRadius*Math.cos(a),z=cz+arenaRadius*Math.sin(a);
    const x1=cx+arenaRadius*Math.cos(a+.035),z1=cz+arenaRadius*Math.sin(a+.035);
    const base=Math.max(0,height?.(x,z)??0);
    const rail=Math.max(40,base+28,(height?.(x1,z1)??0)+28);
    points.push(new Vector3(x,base+4,z),new Vector3(x,n%5===0?arenaCeiling:base+120,z));
    for(const y of [rail,arenaCeiling])points.push(new Vector3(x,y,z),new Vector3(x1,y,z1));
  }
  return points;
}

// Five samples are sufficient at the short tag radius. Test against actual
// terrain so the two pilots cannot tag each other through a ridge.
function clear(a:Vector3,b:Vector3,height:(x:number,z:number)=>number){
  for(let i=1;i<6;i++){
    const t=i/6;
    if(height(a.x+t*(b.x-a.x),a.z+t*(b.z-a.z))>=a.y+t*(b.y-a.y))return false;
  }
  return true;
}

export function order(a:TagRow,b:TagRow){
  return b.points-a.points || b.tags-a.tags;
}

// The lead owns all scoring. A wing can supply its flight pose, never a tag
// or point delta. Missing pilots do not accumulate points while disconnected.
export class TagRound {
  private readonly wanaka:boolean;
  constructor(wanaka=false){this.wanaka=wanaka;}
  readonly frame:TagFrame={time:roundSeconds,it:'',target:'',hold:0,grace:cooldown,waiting:0,rows:[]};
  private roster=new Map<string,TagRow>();
  private remainder=new Map<string,number>();

  crash(id:string){
    const row=this.roster.get(id);
    if(!row || this.frame.time===0)return;
    row.penalty=5;
    if(this.frame.it===id || this.frame.target===id)this.clearHold();
  }

  private clearHold(){
    this.frame.target='';
    this.frame.hold=0;
  }

  advance(dt:number,poses:TagPose[],height:(x:number,z:number)=>number){
    const s=this.frame;
    if(s.time===0 || !Number.isFinite(dt) || dt<=0)return;
    if(poses.length!==s.rows.length || poses.some((p,i)=>p.id!==s.rows[i].id)){
      s.rows=poses.map(p=>{
        let row=this.roster.get(p.id);
        if(!row){
          row={id:p.id,points:0,tags:0,penalty:0};
          this.roster.set(p.id,row);
        }
        return row;
      });
    }
    if(poses.length<2){
      this.clearHold();
      s.grace=cooldown;
      // A slow first load should not cause a forfeit. Once a round has
      // begun, give a disconnected pilot time to reclaim their original role.
      if(s.it){
        s.waiting=Math.max(0,(s.waiting || reconnectSeconds)-dt);
        if(s.waiting<1e-8){
          s.waiting=s.time=0;
          s.it='';
        }
      }
      return;
    }
    s.waiting=0;
    dt=Math.min(s.time,dt);
    let hunter=poses.find(p=>p.id===s.it);
    if(!hunter){
      hunter=poses[0];
      s.it=hunter.id;
      this.clearHold();
      s.grace=cooldown;
    }
    for(let i=0;i<poses.length;i++){
      const row=s.rows[i],p=poses[i];
      const eligible=Math.max(0,dt-row.penalty);
      row.penalty=Math.max(0,row.penalty-dt);
      if(p.id===s.it || outside(p.position,this.wanaka))continue;
      const total=(this.remainder.get(p.id)??0)+eligible;
      const earned=Math.floor(total+1e-8);
      row.points+=earned;
      this.remainder.set(p.id,total-earned);
    }
    s.time=Math.max(0,s.time-dt);
    if(s.time<1e-8)s.time=0;
    const protectedTime=Math.min(s.grace,dt);
    dt-=protectedTime;
    s.grace-=protectedTime;
    if(dt<=0)return;
    const it=this.roster.get(hunter.id)!;
    let best=tagRadius;
    let chosen='';
    if(!it.penalty && !outside(hunter.position,this.wanaka)){
      for(const p of poses){
        if(p===hunter || outside(p.position,this.wanaka) || this.roster.get(p.id)?.penalty)continue;
        const d=p.position.distanceTo(hunter.position);
        if(d>tagRadius || !clear(hunter.position,p.position,height))continue;
        // Preserve a valid lock instead of jumping when another pilot cuts in.
        if(s.target===p.id){chosen=p.id;break;}
        if(d<=best){best=d;chosen=p.id;}
      }
    }
    if(s.target!==chosen)this.clearHold();
    if(!chosen)return;
    s.target=chosen;
    s.hold+=dt;
    if(s.hold+1e-8<tagTime)return;
    it.points+=10;
    it.tags++;
    s.it=chosen;
    s.grace=cooldown;
    this.clearHold();
  }
}

export function readTagFrame(value:unknown):TagFrame|undefined{
  if(!value || typeof value!=='object')return;
  const s=value as TagFrame;
  const time=(x:number,max:number)=>Number.isFinite(x) && x>=0 && x<=max;
  if(!time(s.time,roundSeconds) || !time(s.grace,cooldown) || !time(s.hold,tagTime) || !time(s.waiting,reconnectSeconds) ||
    typeof s.it!=='string' || typeof s.target!=='string' ||
    !Array.isArray(s.rows) || s.rows.length>16)return;
  const ids=new Set<string>();
  for(const r of s.rows){
    if(!r || !r.id || typeof r.id!=='string' || r.id.length>128 || ids.has(r.id) ||
      !Number.isInteger(r.points) || !time(r.points,1000) || !Number.isInteger(r.tags) ||
      !time(r.tags,90) || !time(r.penalty,5))return;
    ids.add(r.id);
  }
  if(s.rows.length>1 && (!ids.has(s.it) || s.target && (!ids.has(s.target) || s.target===s.it)))return;
  return s;
}

const skills={
  cadet:{speed:86,turn:.39,lead:.45},
  veteran:{speed:100,turn:.51,lead:.73},
  ace:{speed:112,turn:.62,lead:.93}
};

/** Bank-limited pursuit, break turns and smooth altitude changes. Flight is
 * kinematic, with lookahead for the coastline and the marked outer ring. */
export class TagBot implements TagPose {
  readonly id:string;
  readonly position:Vector3;
  readonly velocity=new Vector3();
  private readonly skill:typeof skills.veteran;
  private readonly goal=new Vector3();
  private heading=0;
  private target='';
  bank=0;
  pitch=0;
  private speed=100;

  private readonly index:number;
  private readonly height:(x:number,z:number)=>number;
  private readonly alpine:boolean;
  private readonly wanaka:boolean;
  constructor(index:number,difficulty:Difficulty,height:(x:number,z:number)=>number,queenstown=false,wanaka=false){
    this.index=index;
    this.height=height;
    this.alpine=queenstown||wanaka;
    this.wanaka=wanaka;
    this.id='runner-'+index;
    this.skill=skills[difficulty];
    const x=[-56,255,-340][index],z=[-160,-320,-470][index];
    this.position=this.alpine?valleyEntry(x,z,(wanaka?200:250)+index*38,height,wanaka):
      new Vector3(x,Math.max(325+index*38,height(x,z)+80),z);
    this.heading=wanaka?-bayCourse:queenstown?-lakeCourse:0;
    this.velocity.set(Math.sin(this.heading)*this.speed,0,-Math.cos(this.heading)*this.speed);
  }

  step(dt:number,time:number,it:string,poses:TagPose[]){
    const pos=this.position, goal=this.goal;
    const hunter=poses.find(p=>p.id===it)??poses[0];
    const chasing=this.id===it;
    const r=tagDistance(pos,this.wanaka);
    const cx=this.wanaka?bayX:0,cz=this.wanaka?bayZ:0;
    const angle=time*.102+this.index*2.1;
    const wave=Math.sin(time*.39+this.index);
    const drift=(this.alpine?280:370)+this.index*48+120*wave;
    let speed=this.skill.speed;
    if(chasing){
      let best=Infinity;
      let prey=poses[0];
      for(const p of poses){
        if(p===this || outside(p.position,this.wanaka))continue;
        const d=pos.distanceTo(p.position)*(p.id===this.target ? .7 : 1);
        if(d<best){prey=p;best=d;}
      }
      this.target=prey.id;
      const d=pos.distanceTo(prey.position);
      goal.copy(prey.position).addScaledVector(prey.velocity,Math.min(3,d/145)*this.skill.lead);
      speed=d<175 ? Math.max(65,Math.min(this.skill.speed+30,prey.velocity.length()+9)) : this.skill.speed+37;
    }else{
      this.target='';
      const d=pos.distanceTo(hunter.position);
      goal.set(cx+Math.sin(angle)*1000,drift,cz+Math.cos(angle)*970);
      if(d<540){
        const away=Math.atan2(pos.x-hunter.position.x,pos.z-hunter.position.z)+wave*.93;
        goal.set(pos.x+Math.sin(away)*570,drift,pos.z+Math.cos(away)*570);
        speed+=7;
      }
    }
    if(r>1450)goal.set(cx,drift,cz);
    const diff=Math.atan2(goal.x-pos.x,pos.z-goal.z)-this.heading;
    const turn=clamp(Math.atan2(Math.sin(diff),Math.cos(diff)),this.skill.turn);
    this.heading+=turn*dt;
    this.bank+=(turn*1.72-this.bank)*(1-Math.exp(-3*dt));
    this.speed+=clamp(speed-this.speed,dt*14);
    const dx=Math.sin(this.heading),dz=-Math.cos(this.heading);
    let elev=goal.y;
    for(let i=1;i<=5;i++){
      const look=75*i;
      elev=Math.max(elev,this.height(pos.x+dx*look,pos.z+dz*look)+85);
    }
    const pitch=clamp(Math.atan2(elev-pos.y,210),.52);
    this.pitch+=clamp(pitch-this.pitch,dt*.45);
    const horizontal=Math.cos(this.pitch)*this.speed;
    this.velocity.set(dx*horizontal,Math.sin(this.pitch)*this.speed,dz*horizontal);
    pos.addScaledVector(this.velocity,dt);
    pos.y=Math.max(this.height(pos.x,pos.z)+20,pos.y);
  }
}
