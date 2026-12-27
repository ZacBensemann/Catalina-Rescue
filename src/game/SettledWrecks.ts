import {Mesh,Scene,Vector3} from 'three';
import type {MissionEntities} from '../entities/MissionEntities';
import type {PacificWorld} from '../world/PacificWorld';
import {createCatalinaWreck} from '../entities/CatalinaWreck.ts';
import {createFighterWreck} from '../entities/FighterWreck.ts';
import {locateWreck} from './WreckSite.ts';
import {attachWreckDetail} from '../graphics/WreckDetail.ts';

const sinkDuration=8;
const splashInterval=1.2;

type Site=NonNullable<ReturnType<typeof locateWreck>> & {
  section:number, age:number, nextFx:number, flooded:boolean, fighter:boolean, mesh?:ReturnType<typeof createCatalinaWreck>
};

// The relay periodically sends the full recent history. Only integrate new
// descents, never rebuild geometry for a heartbeat or repeat the impact FX.
export class SettledWrecks {
  private scene:Scene;
  private pending?:number[][];
  private sites=new Map<number,Site>();
  private source=new Vector3();
  private drift=new Vector3(2,6,-1);
  readonly markers:{x:number,z:number}[]=[];

  constructor(scene:Scene){this.scene=scene;}
  sync(records:number[][]){this.pending=records;}

  private releaseMesh(site:Site){
    if(site.mesh){
      site.mesh.removeFromParent();
      site.mesh.traverse(node=>{
        if(node instanceof Mesh){
          node.geometry.dispose();
          node.material.dispose();
        }
      });
      site.mesh=undefined;
    }
  }
  private remove(id:number,site:Site){
    this.releaseMesh(site);
    this.sites.delete(id);
  }
  dispose(){
    for(const [id,site] of this.sites)this.remove(id,site);
    this.markers.length=0;
    this.pending=undefined;
  }
  update(dt:number,world:PacificWorld,fx:MissionEntities,time:number,sea:number,eye:Vector3){
    const records=this.pending;
    if(records){
      this.pending=undefined;
      for(const [id,site] of this.sites){
        if(!records.some(r=>r[0]===id))this.remove(id,site);
      }
      for(const record of records){
        const [id,age,section]=record;
        if(!Number.isFinite(age) || age<0)continue;
        const known=this.sites.get(id);
        if(known){known.age=Math.max(age,known.age);continue;}
        const flooded=record[3]===2;
        const fighter=record.length===15 && record[14]===1;
        const pose=fighter?record.slice(0,14):flooded?record.slice():record;
        if(flooded)pose[3]=0;
        const impact=locateWreck(pose,(x,z)=>flooded?0:world.getIslandCollisionHeight(x,z));
        // Arena and GameEngine already emit the initial plunge. Keep later
        // spray on the same phase for all pilots, including late arrivals.
        const nextFx=flooded ? (Math.floor(age/splashInterval)+1)*splashInterval : 0;
        if(impact)this.sites.set(id,{...impact,section,age,flooded,fighter,nextFx});
      }
    }
    this.markers.length=0;
    for(const [id,site] of this.sites){
      site.age+=dt;
      if(site.age>=90){this.remove(id,site);continue;}
      const elapsed=site.age-site.delay;
      if(elapsed<0)continue;
      this.markers.push(site);
      if(site.flooded && elapsed>=sinkDuration-1e-9){
        this.releaseMesh(site);
        continue;
      }
      const {x,y,z,yaw,water}=site;
      if((x-eye.x)**2+(y-eye.y)**2+(z-eye.z)**2>2500**2){
        if(site.mesh)site.mesh.visible=false;
        continue;
      }
      if(!site.mesh){
        site.mesh=site.fighter?createFighterWreck(site.section):createCatalinaWreck(site.section);
        if(!water){
          // Align the wreck to the local hillside once at impact.
          const h=(dx:number,dz:number)=>world.getIslandCollisionHeight(x+dx,z+dz);
          const normal=new Vector3(h(-4,0)-h(4,0),8,h(0,-4)-h(0,4)).normalize();
          site.mesh.quaternion.setFromUnitVectors(new Vector3(0,1,0),normal);
          site.mesh.rotateY(yaw);
        }
        this.scene.add(site.mesh);
        attachWreckDetail(site.mesh,site.section,site.fighter);
      }
      const mesh=site.mesh;
      mesh.visible=true;
      const sink=site.flooded?elapsed/sinkDuration:water?Math.max(0,(site.age-82)/8):0;
      const surface=water?world.getWaveHeight(x,z,time,sea):y;
      mesh.position.set(x,surface-sink*sink*7,z);
      const phase=time*1.6+id;
      if(water)mesh.rotation.set(.045*Math.cos(phase),yaw,.09*Math.sin(phase),'YXZ');
      if(site.flooded){
        if(elapsed>=site.nextFx){
          site.nextFx=(Math.floor(elapsed/splashInterval)+1)*splashInterval;
          fx.spawnWaterSplash(this.source.set(x,surface,z),.23+.12*sink);
        }
        continue;
      }
      const duration=water?10:30;
      if(elapsed<duration && elapsed>=site.nextFx){
        site.nextFx=elapsed+.32;
        this.source.set(x,surface+1,z);
        fx.spawnSoftSmoke(this.source,water?0x676767:0x282420,2.8,12,2.6,.62*(1-elapsed/duration),this.drift);
      }
    }
  }
}
