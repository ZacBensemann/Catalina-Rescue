import {Group,LOD,Mesh,MeshStandardMaterial,Object3D,Scene} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

// Keep the URL list static for Vite. Nothing is fetched until a matching
// local aircraft, ship, rock or wreck is constructed.
const files={
  jumper:new URL('./art/jumper.glb',import.meta.url),
  corsair:new URL('./art/corsair.glb',import.meta.url),
  cockpit:new URL('./art/cockpit.glb',import.meta.url),
  catalina:new URL('./art/catalina.glb',import.meta.url),
  carrier:new URL('./art/carrier.glb',import.meta.url),
  arches:new URL('./art/arches.glb',import.meta.url),
  damage:new URL('./art/damage.glb',import.meta.url),
};
type Art=keyof typeof files;
const templates=new Map<Art,Promise<Group>>();

function load(key:Art){
  let promise=templates.get(key);
  if(!promise){
    promise=new GLTFLoader().loadAsync(files[key].href).then(({scene})=>{
      let count=0;
      scene.traverse(node=>{
        if(!(node instanceof Mesh))return;
        if(!(node.material instanceof MeshStandardMaterial) || !node.geometry.attributes.color)
          throw Error('Expected a vertex painted static mesh');
        node.receiveShadow=true;
        count++;
      });
      if(!count)throw Error('Empty model');
      return scene;
    }).catch(error=>{
      templates.delete(key); // A later flight may retry an interrupted download.
      throw error;
    });
    templates.set(key,promise);
  }
  return promise;
}

// Every base model is flyable immediately. A hangar swap, despawn or flight
// restart can detach its root while the optional asset is still in transit.
export function attachArt(parent:Object3D,key:Art,place?:(model:Group)=>void){
  if(typeof window==='undefined')return;
  return load(key).then(template=>{
    let root=parent;
    while(root.parent)root=root.parent;
    if(!(root instanceof Scene))return;
    const model=template.clone();
    model.name='Blender '+key;
    place?.(model);
    // Hangar, flight and wreck lifetimes are independent. Keep decoded
    // templates CPU-only and let each owner's existing disposal free its GPU data.
    model.traverse(node=>{
      if(node instanceof Mesh){
        node.geometry=node.geometry.clone();
        node.material=node.material.clone();
      }
    });
    if(key==='carrier'||key==='damage'){
      const detail=new LOD();
      detail.addLevel(model,0);
      detail.addLevel(new Group(),key==='carrier'?1400:360,.08);
      parent.add(detail);
    }else parent.add(model);
    root.userData.artReady?.();
  }).catch(error=>console.warn('Optional detail unavailable',key,error));
}
