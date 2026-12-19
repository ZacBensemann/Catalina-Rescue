import {Group, Mesh, Texture} from 'three';
import type {Camera, Material, Object3D, Scene, WebGLRenderer, WebGLRenderTarget} from 'three';

/** Prepare the hidden Catalina interior once, during mission setup. */
export function prepareCockpit(renderer:WebGLRenderer, scene:Scene, camera:Camera,
  cockpitGroup:Object3D, target?:WebGLRenderTarget){
  if(cockpitGroup.visible)return;
  const materials=new Set<Material>();
  const textures=new Set<Texture>();
  const samples=new Group();
  cockpitGroup.traverse(node=>{
    if(!(node instanceof Mesh))return;
    for(const material of Array.isArray(node.material)?node.material:[node.material]){
      if(materials.has(material))continue;
      materials.add(material);
      // A single representative per material suffices for the rigid cabin.
      // Reference the original resources without moving any aircraft meshes.
      samples.add(new Mesh(node.geometry,material));
      for(const value of Object.values(material)){
        if(value instanceof Texture && !value.isRenderTargetTexture)textures.add(value);
      }
    }
  });
  if(!materials.size)return;
  // The composer draws into a linear target. Compiling against the canvas
  // instead would prepare a different tone-mapping and output color variant.
  const previous=renderer.getRenderTarget();
  try{
    if(target)renderer.setRenderTarget(target);
    // Use the world only as the lighting context, never compile all scenery.
    renderer.compile(samples,camera,scene);
  }finally{
    if(target)renderer.setRenderTarget(previous);
  }
  for(const texture of textures)renderer.initTexture(texture);
}
