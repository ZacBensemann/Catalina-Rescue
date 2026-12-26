import {Vector3} from 'three';
import {radarSite, type BreakwaterState} from './Breakwater.ts';
import type {Difficulty} from '../types';

export const shoreSpeed=255;
type Terrain={getIslandCollisionHeight(x:number,z:number):number};

/** A ranging pair followed by corrected pairs. The mount does not track
 * through terrain. Once fired, each tracer flies straight for up to 2.6 s. */
export class CoastalGun {
  readonly muzzle:Vector3;
  constructor(site=radarSite){this.muzzle=new Vector3(site.x+10,13,site.z);}
  private delay=.65;
  private fired=0;

  private blocked(terrain:Terrain,point:Vector3){
    const {x,y,z}=this.muzzle;
    const dx=point.x-x,dy=point.y-y,dz=point.z-z;
    const length=Math.hypot(dx,dz);
    // Resolve the nearby radar mast before switching to hillside scale.
    for(let d=1;d<length;d+=d<26?1:8){
      const t=d/length;
      if(terrain.getIslandCollisionHeight(x+t*dx,z+t*dz)>=y+t*dy)return true;
    }
    return false;
  }

  step(dt:number,state:BreakwaterState,terrain:Terrain,p:Vector3,v:Vector3,difficulty:Difficulty){
    if(!state.coastalStrike || state.radarHp<=0 || state.stage==='complete')return;
    const distanceSq=p.distanceToSquared(this.muzzle);
    if(distanceSq>585**2 || distanceSq<35**2){
      this.delay=.65;
      this.fired=0;
      return;
    }
    this.delay-=dt;
    if(this.delay>0)return;
    // Only sample the terrain when a barrel is due to fire.
    this.delay=.18;
    if(this.blocked(terrain,p))return;
    const aim=p.clone().sub(this.muzzle);
    const closing=aim.dot(v);
    const speedSq=shoreSpeed**2-v.lengthSq();
    if(speedSq<=0)return;
    const flight=(closing+Math.sqrt(closing**2+speedSq*distanceSq))/speedSq;
    if(flight>2.55)return;
    aim.addScaledVector(v,flight);
    // Walk the opening tracers across the flight path. Later pairs close
    // the bracket, so a straight bombing run is riskier than a weaving one.
    const second=this.fired%2===1;
    const spread=this.fired<2 ? 23 : difficulty==='cadet'?13:difficulty==='ace'?5:8;
    const lateral=new Vector3(-aim.z,0,aim.x);
    if(lateral.lengthSq()<.01)lateral.set(1,0,0);
    aim.addScaledVector(lateral.normalize(),second?-spread*.8:spread);
    const target=aim.clone().add(this.muzzle);
    if(target.y<=0 || this.blocked(terrain,target))return;
    this.delay=second?(difficulty==='ace'?1.85:difficulty==='cadet'?3.1:2.45):.16;
    this.fired++;
    return aim.normalize();
  }
}
