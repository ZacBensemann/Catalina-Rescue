import {Vector3,type Scene} from 'three';
import type {MissionEntities} from '../entities/MissionEntities';
import type {PacificWorld} from '../world/PacificWorld';
import {TorpedoTrail} from '../graphics/TorpedoTrail.ts';
import {bombFallTime,bombGravity} from './BombLead.ts';

// Arcade balancing values shared by the sight and the world simulation.
export const torpedoSpeed=40,torpedoArm=60,torpedoRange=1000,torpedoRadius=14.5;
type Point={x:number,y:number,z:number};
export type TorpedoShot=Point & {vx:number,vy:number,vz:number,phase:'air'|'water',run:number};
type Active={shot:TorpedoShot,trail:TorpedoTrail,local:boolean};

export function torpedoWarning(p:Point,v:Point):string{
  if(![p.x,p.y,p.z,v.x,v.y,v.z].every(Number.isFinite))return 'INVALID DROP';
  if(p.y<8)return 'TOO LOW · CLIMB';
  if(p.y>85)return 'TOO HIGH · DESCEND';
  const speed=Math.hypot(v.x,v.z);
  if(speed<30)return 'TOO SLOW · ADD POWER';
  if(speed>110)return 'TOO FAST · REDUCE POWER';
  if(Math.abs(v.y)>15)return 'LEVEL OUT';
  return '';
}

export class TorpedoRack {
  private readonly scene:Scene;
  private readonly active:Active[]=[];
  private readonly spare:TorpedoTrail[]=[];
  private readonly point=new Vector3();
  private readonly velocity=new Vector3();
  private remaining=0;
  feedback='';

  constructor(scene:Scene){this.scene=scene;}

  private message(text:string){
    this.feedback=text;
    this.remaining=2.5;
  }

  release(p:Vector3,v:Vector3,local=true){
    const warning=torpedoWarning(p,v);
    if(warning){
      if(local)this.message(warning);
      return false;
    }
    const shot:TorpedoShot={x:p.x,y:p.y,z:p.z,vx:v.x,vy:v.y,vz:v.z,phase:'air',run:0};
    const trail=this.spare.pop()??new TorpedoTrail(this.scene);
    this.active.push({shot,trail,local});
    if(local)this.message('TORPEDO AWAY');
    return true;
  }

  step(dt:number,world:PacificWorld,entities:MissionEntities,time:number,sea:number,authority:boolean,explode:()=>void){
    if(!(dt>0))return;
    if((this.remaining-=dt)<=0)this.feedback='';
    for(let i=this.active.length-1;i>=0;i--){
      const {shot,trail,local}=this.active[i];
      if(this.advance(shot,local,dt,world,entities,time,sea,authority,explode)){
        trail.update(shot,time,sea);
      }else{
        this.active.splice(i,1);
        trail.hide();
        this.spare.push(trail);
      }
    }
  }

  private advance(s:TorpedoShot,local:boolean,dt:number,world:PacificWorld,entities:MissionEntities,time:number,sea:number,authority:boolean,explode:()=>void){
    // Subdivide long frames so a surface run cannot tunnel through a beach
    // or a patrol boat. Carry the unused part of the entry step into the sea.
    while(dt>0){
      const airborne=s.phase==='air';
      const speed=airborne?Math.hypot(s.vx,s.vz):torpedoSpeed;
      const step=Math.min(dt,1.5/speed,airborne?Infinity:(torpedoRange-s.run)/speed);
      const x=s.x+s.vx*step,z=s.z+s.vz*step;
      const wave=world.getWaveHeight(x,z,time-dt+step,sea);
      const land=world.getIslandCollisionHeight(x,z);
      const y=airborne?s.y+s.vy*step-.5*bombGravity*step*step:wave;
      if(land>=wave && y<=land){
        if(local)this.message('SHORE IMPACT');
        if(!airborne)entities.spawnWaterSplash(this.point.set(x,wave,z),1);
        return false;
      }
      if(airborne && y<=wave){
        const entry=Math.min(step,bombFallTime(s,this.velocity.set(s.vx,s.vy,s.vz),wave));
        s.x+=s.vx*entry;
        s.z+=s.vz*entry;
        s.y=wave;
        s.phase='water';
        s.vx*=torpedoSpeed/speed;
        s.vz*=torpedoSpeed/speed;
        s.vy=0;
        dt-=entry;
        if(local)this.message('WATER ENTRY');
        entities.spawnWaterSplash(this.point.set(s.x,wave,s.z),1.8);
      }else{
        dt-=step;
        s.x=x;s.y=y;s.z=z;
        if(airborne){
          s.vy-=bombGravity*step;
          continue;
        }
        s.run+=torpedoSpeed*step;
      }
      for(const target of entities.enemies){
        if(target.kind!=='gunboat'||target.hp<=0)continue;
        const dx=s.x-target.position.x,dz=s.z-target.position.z;
        if(dx*dx+dz*dz>torpedoRadius*torpedoRadius)continue;
        // Avoid arming an instant too soon on a frame which crosses the
        // arming line with the nose already inside the contact radius.
        const past=(s.run-torpedoArm)/torpedoSpeed;
        if(past<0 || (past<=step &&
          Math.hypot(dx-s.vx*past,dz-s.vz*past)<torpedoRadius)){
          if(local)this.message('UNARMED · TOO CLOSE');
          return false;
        }
        if(local)this.message('HIT · GUNBOAT');
        entities.spawnWaterSplash(this.point.set(s.x,s.y,s.z),3);
        entities.spawnExplosion(this.point,0xff8732,24,15);
        explode();
        if(authority){
          target.hp-=180;
          if(target.hp<=0)entities.spawnExplosion(target.position,0xff4422,18,12);
        }
        return false;
      }
      if(s.run>=torpedoRange-1e-8){
        if(local)this.message('RUN ENDED');
        return false;
      }
    }
    return true;
  }

  dispose(){
    for(const {trail} of this.active)trail.dispose();
    for(const trail of this.spare)trail.dispose();
    this.active.length=this.spare.length=0;
    this.feedback='';
  }
}
