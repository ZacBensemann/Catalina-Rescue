import {canopyDetail} from './CanopyDetail.ts';
import type {PacificMap} from './PacificMaps.ts';
import {type Group, InstancedMesh, Mesh, MeshStandardMaterial} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {CoastDetail} from './CoastDetail.ts';
import type {FoliageWind} from './Tasman';

// Both forests are built before the first camera update. Bind the wind and
// allocate the detailed crown just once, even for a mission with two batches.
export function addCanopyLayers(group:Group,wind:FoliageWind,map:PacificMap,layers:CoastDetail[]){
  const island=group.getObjectByName('coast-canopy');
  if(!(island instanceof InstancedMesh))return;
  const model=canopyDetail(map,island);
  wind.bind(model.geometry,model.material as MeshStandardMaterial,y=>.64*((y+1)*.5)**2);
  layers.push(new CoastDetail(island,model));
  const range=group.getObjectByName('range-canopy');
  if(range instanceof InstancedMesh){
    // MissionRange places at most one tree per 50.78 m grid vertex. At
    // 180 m retention distance the camera spans at most 8x8 vertices.
    layers.push(new CoastDetail(range,model,{nearLimit:64}));
  }
}

export async function loadCoastModels(group:Group,wind:FoliageWind,map:PacificMap) {
  const url=new URL('./coast.glb',import.meta.url);
  const {scene}=await new GLTFLoader().loadAsync(url.href);
  // A flight can restart while the asset is in transit. The old scene is
  // detached and its GPU resources have already been released in that case.
  if(!group.parent)return [];
  const layers:CoastDetail[]=[];
  // Dense shores can put over 140 eight-frond palms in the near batch.
  // Recheck twice as often by distance to soften the shorter approach.
  const distances=map==='coral'||map==='lagoon'?{enter:85,leave:105,refresh:10}:undefined;
  try {
    for(const key of ['trunk','frond','rock']){
      const base=group.getObjectByName('coast-'+key);
      if(!(base instanceof InstancedMesh))continue;
      const template=scene.getObjectByName(key);
      if(!(template instanceof Mesh) || !(template.material instanceof MeshStandardMaterial))
        throw Error('Invalid coastal mesh '+key);
      if(key==='frond')wind.bind(template.geometry,template.material,(_,z)=>1.95*(z/6.2)**1.5);
      layers.push(new CoastDetail(base,template,distances));
    }
    addCanopyLayers(group,wind,map,layers);
    return layers;
  } catch(error) {
    layers.forEach(layer=>layer.dispose());
    throw error;
  }
}
