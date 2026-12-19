import {Texture} from 'three';
import type {Camera, Material, Object3D, Scene, WebGLRenderer, WebGLRenderTarget} from 'three';

/** Prepare the hidden aircraft interior once, during mission setup. */
export function prepareCockpit(renderer:WebGLRenderer, scene:Scene, camera:Camera,
  cockpitGroup:Object3D, target?:WebGLRenderTarget){
  if(cockpitGroup.visible)return;
  let materials:Set<Material>;
  // The composer draws into a linear target. Compiling against the canvas
  // instead would prepare a different tone-mapping and output color variant.
  const previous=renderer.getRenderTarget();
  try{
    if(target)renderer.setRenderTarget(target);
    // Three compiles hidden children too. Keep real meshes so a shared material
    // gets both regular and instanced variants under the world's lighting.
    materials=renderer.compile(cockpitGroup,camera,scene);
  }finally{
    if(target)renderer.setRenderTarget(previous);
  }
  const textures=new Set<Texture>();
  for(const material of materials){
    for(const value of Object.values(material)){
      if(value instanceof Texture && !value.isRenderTargetTexture)textures.add(value);
    }
  }
  for(const texture of textures)renderer.initTexture(texture);
}
