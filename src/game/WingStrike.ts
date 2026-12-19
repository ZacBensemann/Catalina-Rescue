import {Vector3,type Quaternion} from 'three';
import type {MissionEntities} from '../entities/MissionEntities';

const tip=new Vector3(),point=new Vector3(),velocity=new Vector3();

/** A short scrape on the outer panel. The effect pool copies each vector. */
export function wingStrike(position:Vector3,rotation:Quaternion,side:1|2,fx:MissionEntities):void {
  const sign=side===1?-1:1;
  tip.set(sign*13.3,3.2,-1.3).applyQuaternion(rotation).add(position);
  fx.spawnFireFlash(tip,0xfff1be,1.9,.09);
  for(let i=0;i<6;i++){
    const t=(i+1)/6;
    point.set(sign*t*(Math.random()-.4),t*(Math.random()-.5)*2,2.4*t)
      .applyQuaternion(rotation).add(tip);
    fx.spawnFireFlash(point,i%2?0xffb438:0xffedb1,.68-.32*t,.08+.09*t);
    // Keep the flecks small and shrinking as the slipstream separates them.
    velocity.set(sign*(Math.random()-.3)*9,Math.random()*10-6,-24-Math.random()*16)
      .applyQuaternion(rotation);
    fx.spawnSoftSmoke(point,i%2?0x434a50:0xb3bbc1,.42,.14,.35+.2*t,.96,velocity);
  }
}
