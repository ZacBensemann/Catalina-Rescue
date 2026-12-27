import type {Object3D} from 'three';
import {attachArt} from './BlenderArt.ts';

// The GLB uses the settled starboard Catalina's crushed wing and engine centres.
// Keep the shared buffers intact when a site sinks or expires.
export function attachWreckDetail(parent:Object3D,section:number,fighter:boolean){
  attachArt(parent,'damage',model=>{
    const wing=model.getObjectByName('WingRupture')!;
    const tail=model.getObjectByName('TailRupture')!;
    const engine=model.getObjectByName('BrokenRadial')!;
    if(fighter){
      // FighterWreck retains a severed wing even when the tail is displaced.
      wing.position.set(1.88,.28,-1);
      wing.scale.set(.46,.4,.45);
      engine.position.set(0,.12,-3.93);
      engine.scale.setScalar(.81);
    }
    if(section===2 && !fighter)wing.removeFromParent();
    else tail.removeFromParent();
    if(section===-1)model.scale.x*=-1;
  });
}
