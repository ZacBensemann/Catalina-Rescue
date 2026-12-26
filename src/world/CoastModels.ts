import {canopyDetail} from './CanopyDetail.ts';
import type {PacificMap} from './PacificMaps.ts';
import {type Group, InstancedMesh, Mesh, MeshStandardMaterial} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {CoastDetail} from './CoastDetail.ts';
import type {FoliageWind} from './Tasman';

export async function loadCoastModels(group:Group,wind:FoliageWind,map:PacificMap) {
  const url=new URL('./coast.glb',import.meta.url);
  const {scene}=await new GLTFLoader().loadAsync(url.href);
  // A flight can restart while the asset is in transit. The old scene is
  // detached and its GPU resources have already been released in that case.
  if(!group.parent)return [];
  const layers:CoastDetail[]=[];
  try {
    for(const key of ['trunk','frond','rock']){
      const base=group.getObjectByName('coast-'+key);
      if(!(base instanceof InstancedMesh))continue;
      const template=scene.getObjectByName(key);
      if(!(template instanceof Mesh) || !(template.material instanceof MeshStandardMaterial))
        throw Error('Invalid coastal mesh '+key);
      if(key==='frond')wind.bind(template.geometry,template.material,(_,z)=>1.95*(z/6.2)**1.5);
      layers.push(new CoastDetail(base,template));
    }
    const canopy=group.getObjectByName('coast-canopy');
    if(canopy instanceof InstancedMesh){
      const model=canopyDetail(map,canopy);
      wind.bind(model.geometry,model.material as MeshStandardMaterial,y=>.64*((y+1)*.5)**2);
      layers.push(new CoastDetail(canopy,model));
    }
    return layers;
  } catch(error) {
    layers.forEach(layer=>layer.dispose());
    throw error;
  }
}
