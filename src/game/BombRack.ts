import {Group,Mesh,MeshStandardMaterial,SphereGeometry,BoxGeometry,Vector3,type Scene} from 'three';
import type {MissionEntities} from '../entities/MissionEntities';
import type {PacificWorld} from '../world/PacificWorld';

import {radarSite,fuelSite} from './Breakwater.ts';
import {bombFallTime,bombGravity as gravity} from './BombLead.ts';

export function seaImpact(p:Vector3,v:Vector3){
  const seconds=bombFallTime(p,v);
  return new Vector3(p.x+seconds*v.x,0,p.z+seconds*v.z);
}

export function blastDamage(distance:number){
  return Math.max(0,180*(1-distance/55));
}

export class BombRack {
  private active:{body:Group,velocity:Vector3}[]=[];
  private spare:Group[]=[];
  private scene:Scene;
  constructor(scene:Scene){this.scene=scene;}

  private build(){
    const body=new Group();
    const paint=new MeshStandardMaterial({color:0x5b6137,roughness:.62});
    const shell=new Mesh(new SphereGeometry(.24,10,8),paint);
    shell.scale.z=3.4;
    body.add(shell);
    const fin=new BoxGeometry(.64,.045,.38);
    for(const angle of [0,Math.PI/2]){
      const plate=new Mesh(fin,paint);
      plate.position.z=.64;
      plate.rotation.z=angle;
      body.add(plate);
    }
    this.scene.add(body);
    return body;
  }

  release(p:Vector3,v:Vector3){
    const body=this.spare.pop()??this.build();
    body.visible=true;
    body.position.copy(p);
    this.active.push({body,velocity:v.clone()});
  }

  step(dt:number,world:PacificWorld,entities:MissionEntities,time:number,sea:number,authority:boolean,explode:()=>void){
    for(let i=this.active.length-1;i>=0;i--){
      const {body,velocity}=this.active[i];
      const p=body.position;
      p.addScaledVector(velocity,dt);
      p.y-=.5*gravity*dt*dt;
      velocity.y-=gravity*dt;
      body.quaternion.setFromUnitVectors(new Vector3(0,0,-1),velocity.clone().normalize());
      const land=world.getIslandCollisionHeight(p.x,p.z);
      const wave=world.getWaveHeight(p.x,p.z,time,sea);
      const surface=Math.max(land,wave);
      if(p.y>surface)continue;
      p.y=surface;
      if(wave>=land)entities.spawnWaterSplash(p,3);
      entities.spawnExplosion(p,0xff8732,24,15);
      explode();
      if(authority && world.coastalDefence){
        // The mast can intercept a bomb above the platform itself.
        const site=world.coastalDefence.radarSite??radarSite;
        const range=Math.hypot(p.x-site.x,p.z-site.z);
        world.coastalDefence.damageRadar(blastDamage(range));
        if(world.coastalDefence.state?.blackout){
          const tanks=world.coastalDefence.fuelSite??fuelSite;
          world.coastalDefence.damageFuel(blastDamage(Math.hypot(p.x-tanks.x,p.z-tanks.z)));
        }
      }
      if(authority)for(const target of entities.enemies){
        if(target.kind!=='gunboat'||target.hp<=0)continue;
        target.hp-=blastDamage(p.distanceTo(target.position));
        if(target.hp<=0)entities.spawnExplosion(target.position,0xff4422,18,12);
      }
      this.active.splice(i,1);
      body.visible=false;
      this.spare.push(body);
    }
  }
}
