import {Texture} from 'three';
import type {Camera, Material, Object3D, Scene, WebGLRenderer, WebGLRenderTarget} from 'three';

function prepare(renderer:WebGLRenderer, scene:Scene, camera:Camera, scope:Object3D,
  cockpitGroup:Object3D, target:WebGLRenderTarget|null){
  // The composer draws into a linear target. Compiling against the canvas
  // instead would prepare a different tone-mapping and output color variant.
  const previous=renderer.getRenderTarget();
  const face=previous?renderer.getActiveCubeFace():0;
  const level=previous?renderer.getActiveMipmapLevel():0;
  try{
    if(previous!==target)renderer.setRenderTarget(target);
    // Three compiles hidden meshes in scope, using the visible world lights.
    renderer.compile(scope,camera,scene);
  }finally{
    if(previous!==target)renderer.setRenderTarget(previous,face,level);
  }
  const materials=new Set<Material>();
  cockpitGroup.traverse(child=>{
    if(!('material' in child))return;
    const list=Array.isArray(child.material)?child.material:[child.material];
    for(const material of list)if(material)materials.add(material);
  });
  const textures=new Set<Texture>();
  for(const material of materials){
    for(const value of Object.values(material)){
      if(value instanceof Texture && !value.isRenderTargetTexture)textures.add(value);
    }
  }
  for(const texture of textures)renderer.initTexture(texture);
}

/** At launch, include the boats and equipment seen from the belly camera. */
export function prepareCockpit(renderer:WebGLRenderer, scene:Scene, camera:Camera,
  cockpitGroup:Object3D, target?:WebGLRenderTarget){
  prepare(renderer,scene,camera,scene,cockpitGroup,target??null);
}

/** Call once for a newly spawned fighter after its lights join the scene. */
export function prepareArenaCockpit(renderer:WebGLRenderer, scene:Scene, camera:Camera,
  cockpitGroup:Object3D, target?:WebGLRenderTarget){
  prepare(renderer,scene,camera,cockpitGroup,cockpitGroup,target??null);
}
