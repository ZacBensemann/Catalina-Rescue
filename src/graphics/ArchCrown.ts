import * as T from 'three';
import type {Passage} from '../game/NatureRoutes.ts';
import {attachArt} from './BlenderArt.ts';

/** Cosmetic summit detail. Keep the surveyed vault, waterline and hit mesh intact. */
export function attachArchCrown(rock:T.Mesh,g:Passage){
  attachArt(rock,'arches',model=>{
    const surface=rock.geometry.getAttribute('position');
    const phase=g.x*.014+g.z*.008;
    for(const side of [-1,1]){
      const crag=model.getObjectByName(side<0?'Basalt':'Karst');
      if(!crag)continue;
      // Anchor on the actual outer ridge, including any existing canopy.
      // The roots extend another 19 m below the pivot through that canopy.
      const summit=new T.LOD();
      let y=40;
      for(let i=0;i<surface.count;i++){
        if(side*surface.getX(i)<g.radius+30 || surface.getY(i)<=y)continue;
        y=surface.getY(i);
        summit.position.fromBufferAttribute(surface,i);
      }
      if(y===40){
        crag.visible=false;
        continue;
      }
      summit.position.y-=4;
      summit.rotation.y=phase+side*1.13;
      summit.scale.setScalar(1+.14*Math.sin(phase*side));
      crag.position.set(0,0,0);
      summit.addLevel(crag,0);
      summit.addLevel(new T.Group(),2600,.08);
      model.add(summit);
    }
  });
}
