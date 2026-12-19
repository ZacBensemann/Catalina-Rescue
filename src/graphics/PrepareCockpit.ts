import {Texture} from 'three';
import type {Camera, Material, Object3D, Scene, WebGLRenderer, WebGLRenderTarget} from 'three';

/** Prepare programs for all camera directions once, during mission setup. */
export function prepareCockpit(renderer:WebGLRenderer, scene:Scene, camera:Camera,
  cockpitGroup:Object3D, target?:WebGLRenderTarget){
  let materials:Set<Material>;
  // The composer draws into a linear target. Compiling against the canvas
  // instead would prepare a different tone-mapping and output color variant.
  const previous=renderer.getRenderTarget();
  try{
    if(target)renderer.setRenderTarget(target);
    // The belly camera can see previously culled boats and equipment.
    // Compile their material variants with the world already lit, before a
    // view switch can block the driver. Three includes the hidden interior.
    renderer.compile(scene,camera);
    materials=new Set<Material>();
    cockpitGroup.traverse(child=>{
      if(!('material' in child))return;
      const list=Array.isArray(child.material)?child.material:[child.material];
      for(const material of list)if(material)materials.add(material);
    });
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
