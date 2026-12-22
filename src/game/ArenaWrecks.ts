import type {ArenaModelId} from '../../server/weapons.mjs';
import type {Scene} from 'three';
import type {MissionEntities} from '../entities/MissionEntities';
import type {PacificWorld} from '../world/PacificWorld';
import {FallingAircraft} from './Breakup.ts';
import {SurfaceDamage} from './Duel.ts';

const step=1/90;

// Cosmetic only. The relay owns deaths and the five-second respawn timer.
export class ArenaWrecks {
  private readonly active:{fall:FallingAircraft,age:number,rate:number,remaining:number}[]=[];
  private readonly scene:Scene;

  constructor(scene:Scene){this.scene=scene;}

  add(slot:number,pose:number[],surfaces:number[]|undefined,kind:ArenaModelId='catalina'){
    if(pose.length!==10 || !pose.every(Number.isFinite) || Math.abs(pose[1])>21000 ||
      Math.abs(pose[0])>100000 || Math.abs(pose[2])>100000)return;
    const damage=new SurfaceDamage();
    damage.sync(surfaces);
    const section=damage.fracture || (slot%2 ? 1 : -1);
    if(this.active.length===3)this.active.shift()!.fall.dispose();
    const fall=new FallingAircraft([slot,section,...pose],this.scene,kind);
    // Allow four seconds for descent and a short tail for detached panels.
    this.active.push({fall,rate:fall.fallRate,age:0,remaining:0});
  }

  update(dt:number,world:PacificWorld,fx:MissionEntities,time:number,sea:number){
    for(let i=this.active.length-1;i>=0;i--){
      const item=this.active[i],fall=item.fall;
      item.age+=dt;
      item.remaining+=Math.min(dt,.1)*item.rate;
      while(item.remaining>=step && (!fall.impacted || fall.plane.debris!.visible)){
        item.remaining-=step;
        fall.step(step,world,fx,time,sea,item.rate/8);
      }
      if(item.age>=4.75 || (fall.impacted && !fall.plane.debris!.visible)){
        fall.dispose();
        this.active.splice(i,1);
      }
    }
  }
}
