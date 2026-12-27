// Isolated Vite test page. Use the same loader and Three.js version as CoastModels.
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export async function preview(required) {
  const {scene:model,animations}=await new GLTFLoader().loadAsync('/preview.glb');
  const box=new T.Box3().setFromObject(model,true);
  const center=box.getCenter(new T.Vector3());
  const radius=box.getBoundingSphere(new T.Sphere()).radius;
  if(!Number.isFinite(radius) || radius<=0)throw Error('Empty or non-finite bounds');
  const colors=new Set(), nodes=[];
  model.traverse(node=>{
    if(node.name)nodes.push({name:node.name,position:node.getWorldPosition(new T.Vector3()).toArray()});
    if(!node.isMesh)return;
    for(const [key,attribute] of Object.entries(node.geometry.attributes)){
      if(!attribute.array.every(Number.isFinite))throw Error(node.name+' has non-finite '+key);
    }
    for(const material of [node.material].flat())colors.add(material.color.getHexString());
  });
  for(const name of required)if(!model.getObjectByName(name))throw Error('Missing node '+name);
  const scene=new T.Scene();
  const sun=new T.DirectionalLight(0xffefd8,2.4);
  sun.position.set(4,6,-3);
  scene.add(model,sun,new T.HemisphereLight(0xf5fbff,0x9cacc2,1.6));
  const camera=new T.PerspectiveCamera(36,900/720,radius*.01,radius*10);
  camera.position.set(1,.48,-1.35).setLength(radius*3.55).add(center);
  camera.lookAt(center);
  const renderer=new T.WebGLRenderer({canvas:document.querySelector('canvas'),antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(900,720);
  renderer.setClearColor(0x273845);
  renderer.render(scene,camera);
  const {calls:draws,triangles}=renderer.info.render;
  if(!triangles || renderer.getContext().getError())throw Error('Model failed to render');
  return {min:box.min.toArray(),max:box.max.toArray(),colors:[...colors],nodes,
    clips:animations.map(clip=>clip.name),triangles,draws};
}
