import {Light,Scene,Texture,Vector4} from 'three';
import type {Camera, Material, Object3D, WebGLRenderer, WebGLRenderTarget} from 'three';

// compile() links programs, but the first draw still builds vertex bindings
// and discovers uniforms. Borrow the actual cockpit and lights for one pixel.
function drawCockpit(renderer:WebGLRenderer, scene:Scene, camera:Camera, cockpit:Object3D){
  const stage=new Scene();
  stage.environment=scene.environment;
  stage.environmentIntensity=scene.environmentIntensity;
  stage.environmentRotation.copy(scene.environmentRotation);
  stage.fog=scene.fog;
  // This temporary list is non-owning. Never reparent the live aircraft or
  // walk the world's render hooks, update transforms, or redraw shadow maps.
  stage.matrixWorldAutoUpdate=false;
  stage.children.push(cockpit);
  scene.traverseVisible(child=>{
    if(child instanceof Light && child.layers.test(camera.layers))stage.children.push(child);
  });
  const visible=cockpit.visible, culled:Object3D[]=[];
  const scissor=renderer.getScissor(new Vector4()), test=renderer.getScissorTest();
  const shadows=renderer.shadowMap, {autoUpdate,needsUpdate}=shadows;
  const clear=renderer.autoClear;
  try{
    cockpit.visible=true;
    cockpit.traverse(child=>{
      if(child.frustumCulled){culled.push(child);child.frustumCulled=false;}
    });
    shadows.autoUpdate=shadows.needsUpdate=false;
    renderer.autoClear=false;
    renderer.setScissor(0,0,1,1);
    renderer.setScissorTest(true);
    renderer.render(stage,camera);
  }finally{
    cockpit.visible=visible;
    for(const child of culled)child.frustumCulled=true;
    stage.children.length=0;
    shadows.autoUpdate=autoUpdate;
    shadows.needsUpdate=needsUpdate;
    renderer.autoClear=clear;
    renderer.setScissor(scissor);
    renderer.setScissorTest(test);
  }
}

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
    try{
      drawCockpit(renderer,scene,camera,cockpitGroup);
    }catch(error){
      // An optional warm draw must never prevent takeoff.
      console.warn('Cockpit pre-render skipped',error);
    }
  }finally{
    // Rebind even if the same target was active, to restore its own scissor.
    if(previous || target)renderer.setRenderTarget(previous,face,level);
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
