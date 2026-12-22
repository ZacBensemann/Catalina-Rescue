import {PerspectiveCamera,Quaternion,Scene,Vector3} from 'three';
import {FormationPlane,type Fracture} from '../entities/FormationPlane.ts';
import {fracturedFighter} from './FighterLOD.ts';
import type {ArenaModelId} from '../../server/weapons.mjs';
import {CrashBlast} from './CrashBlast.ts';
import {CrashFragments} from './CrashFragments.ts';
import type {MissionEntities} from '../entities/MissionEntities';
import type {PacificWorld} from '../world/PacificWorld';

const up=new Vector3(0,1,0);
const forward=new Vector3(0,0,-1);

// Integrate the asymmetric descent at a fixed step. Compress high altitude
// falls for the replay without changing the trajectory between browsers.
export class FallingAircraft {
  readonly plane:FormationPlane|ReturnType<typeof fracturedFighter>;
  private readonly burnPoint=new Vector3();
  readonly velocity:Vector3;
  readonly fragmentVelocity:Vector3;
  readonly section:Fracture;
  readonly axis:Vector3;
  readonly side:number;
  readonly pilot:number;
  private readonly heading=new Quaternion();
  private readonly direction=new Vector3();
  private readonly flame=new Vector3();
  private spin=0;
  private smoke=0;
  impacted=false;
  water=false;
  constructor(row:number[],scene:Scene,kind:ArenaModelId='catalina'){
    this.pilot=row[0];
    this.section=row[1] as Fracture;
    this.side=this.section===2?1:this.section;
    const fighter=kind!=='catalina';
    this.plane=fighter?fracturedFighter(kind,this.section):new FormationPlane(this.section);
    if(this.section===2)this.burnPoint.set(0,fighter?.1:3,fighter?2.8:7);
    else this.burnPoint.set((fighter?1.5:6.5)*this.side,fighter?-.25:3,fighter?-.5:-1);
    const {root,debris}=this.plane;
    root.position.fromArray(row,2);
    root.quaternion.fromArray(row,5).normalize();
    this.velocity=new Vector3().fromArray(row,9).clampLength(0,220);
    this.axis=this.velocity.clone().setY(0);
    if(this.axis.lengthSq()<1)this.axis.copy(forward);
    this.axis.normalize();
    debris!.position.applyQuaternion(root.quaternion).add(root.position);
    debris!.quaternion.copy(root.quaternion);
    this.fragmentVelocity=this.velocity.clone().multiplyScalar(.86)
      .add(new Vector3(this.side*6,7,3).applyQuaternion(root.quaternion));
    scene.add(root,debris!);
  }

  // Both live observers and the pilot use the same time compression.
  get fallRate(){
    const climb=Math.max(0,this.velocity.y);
    const height=Math.max(1,this.plane.root.position.y)+climb*climb/19.62;
    return Math.max(1,(climb/9.81+Math.sqrt(height/4.9)+height/300)/4);
  }

  dispose(){this.plane.disposeFracture();}

  step(dt:number,world:PacificWorld,fx:MissionEntities,time:number,sea:number,smokeInterval=.06){
    const {root,debris}=this.plane;
    const piece=debris!;
    if(piece.visible){
      this.fragmentVelocity.multiplyScalar(1-.42*dt);
      this.fragmentVelocity.y-=9.81*dt;
      piece.position.addScaledVector(this.fragmentVelocity,dt);
      piece.rotateX(2.8*dt).rotateZ(this.side*4.3*dt);
      const p=piece.position;
      const ground=world.getIslandCollisionHeight(p.x,p.z);
      const wave=world.getWaveHeight(p.x,p.z,time,sea);
      if(p.y<=Math.max(ground,wave)){
        p.y=Math.max(ground,wave);
        piece.visible=false;
        if(wave>=ground)fx.spawnWaterSplash(p,this.section===2 ? .75 : 1.15);
        else fx.spawnSoftSmoke(p,0xb69b78,2,8,1.2,.62,new Vector3(1,4,0));
      }
    }
    if(this.impacted)return;
    const p=root.position,v=this.velocity;
    this.spin+=(2.65-this.spin)*dt*1.8;
    v.applyAxisAngle(up,-this.side*.18*this.spin*dt);
    v.multiplyScalar(1-.035*dt);
    v.y-=10.6*dt;
    p.addScaledVector(v,dt);
    root.quaternion.slerp(this.heading.setFromUnitVectors(forward,this.direction.copy(v).normalize()),dt*.32);
    root.rotateZ(-this.side*this.spin*dt);
    if(this.section===2)root.rotateX(-1.4*dt);
    this.plane.update(dt,.3);
    this.smoke-=dt;
    if(this.smoke<=0){
      this.smoke=Math.max(smokeInterval,p.y/13000);
      const fire=this.flame.copy(this.burnPoint).applyQuaternion(root.quaternion).add(p);
      fx.spawnSoftSmoke(fire,0x27211f,2.8,10,1.9,.8);
      fx.spawnFireFlash(fire,0xff7624,4.6,.15);
    }
    const land=world.getIslandCollisionHeight(p.x,p.z);
    const wave=world.getWaveHeight(p.x,p.z,time,sea);
    if(p.y>Math.max(land,wave)+1)return;
    this.impacted=true;
    this.water=wave>=land;
    p.y=Math.max(land,wave);
    root.visible=false;
    fx.spawnExplosion(p,0xff9337,32,17);
    if(this.water)fx.spawnWaterSplash(p,4);
  }
}

export class Breakup {
  private aircraft:FallingAircraft[]=[];
  private elapsed=0;
  private accumulator=0;
  private rate=1;
  private aftermath=0;
  private offset=new Vector3();
  private impacts:{blast:CrashBlast,fragments:CrashFragments}[]=[];
  private scene:Scene;
  get done(){return this.aftermath>=2.25;}
  get focus(){return this.aircraft[0];}
  get label(){
    const f=this.focus;
    if(f.impacted)return f.water?'WATER IMPACT':'GROUND IMPACT';
    return f.section===2?'TAIL SEPARATION':f.section===1?'RIGHT WING LOST':'LEFT WING LOST';
  }

  constructor(rows:unknown,scene:Scene,lead:boolean){
    this.scene=scene;
    if(!Array.isArray(rows))return;
    for(const row of rows.slice(0,2)){
      if(!Array.isArray(row)||row.length!==12||!row.every(Number.isFinite)||![-1,1,2].includes(row[1]))continue;
      // Bound work even if a corrupt pose arrives over the relay.
      if(Math.abs(row[3])>21000 || Math.abs(row[2])>100000 || Math.abs(row[4])>100000)continue;
      const f=new FallingAircraft(row,scene);
      this.aircraft.push(f);
      this.rate=Math.max(this.rate,f.fallRate);
    }
    this.aircraft.sort((a,b)=>lead?a.pilot-b.pilot:b.pilot-a.pilot);
    if(this.focus)this.offset.copy(this.focus.axis).multiplyScalar(-28)
      .addScaledVector(this.focus.axis.clone().cross(up),18).setY(10);
  }

  dispose(){
    for(const f of this.aircraft)f.dispose();
    for(const {blast,fragments} of this.impacts){blast.dispose();fragments.dispose();}
    this.impacts.length=0;
  }

  update(dt:number,camera:PerspectiveCamera,world:PacificWorld,fx:MissionEntities,time:number,sea:number,impact:()=>void,live=false){
    if(this.done || !this.focus)return;
    const step=1/90;
    const rate=Math.min(45,this.rate);
    this.accumulator+=Math.min(.1,dt)*rate;
    // Detached panels keep tumbling through the brief impact hold.
    while(this.accumulator>=step && this.aircraft.some(f=>!f.impacted || f.plane.debris!.visible)){
      this.accumulator-=step;
      this.elapsed+=step;
      for(const f of this.aircraft){
        const hit=f.impacted;
        f.step(step,world,fx,live?time:time+this.elapsed,sea,live?rate*.065:.06);
        if(!hit && f.impacted){
          const root=f.plane.root;
          this.impacts.push({
            blast:new CrashBlast(this.scene,root.position,f.water),
            fragments:new CrashFragments(this.scene,root,root.position,root.quaternion,f.velocity)
          });
          impact();
        }
      }
    }
    if(this.aircraft.every(f=>f.impacted))this.aftermath+=dt;
    for(const {blast,fragments} of this.impacts){
      blast.update(dt);
      fragments.update(dt,(x,z)=>Math.max(world.getIslandCollisionHeight(x,z),world.getWaveHeight(x,z,time,sea)));
    }
    if(!live)fx.updateEffects(dt*(this.aftermath?1:Math.min(3,this.rate)));
    const p=this.focus.plane.root.position;
    camera.position.copy(p).add(this.offset);
    camera.position.y=Math.max(camera.position.y,world.getIslandCollisionHeight(camera.position.x,camera.position.z)+5);
    camera.up.copy(up);
    camera.lookAt(p);
    camera.updateMatrixWorld();
  }
}
