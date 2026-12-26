import {Scene,type PerspectiveCamera,type WebGLRenderer,type WebGLRenderTarget} from 'three';
import {Pass} from 'three/examples/jsm/postprocessing/Pass.js';
import {N8AOPass} from 'n8ao';

/** Scene pass for the HDR composer. OutputPass owns tone mapping and gamma. */
export class ContactPass extends Pass {
  private readonly ao:N8AOPass;
  private disposed=false;

  constructor(scene:Scene,camera:PerspectiveCamera){
    super();
    // N8AO writes its composite to writeBuffer, unlike Three's RenderPass.
    this.needsSwap=true;
    // 2.1.2 inspects the scene in its constructor. Skip the transparent
    // canopy/cloud detection, which would allocate two extra scene passes.
    const ao=this.ao=new N8AOPass(new Scene(),camera,2,2);
    ao.autoDetectTransparency=false;
    ao.configuration.transparencyAware=false;
    ao.scene=scene;
    ao.setQualityMode('Performance');
    Object.assign(ao.configuration,{
      halfRes:true,
      depthMips:false,
      accumulate:false,
      gammaCorrection:false,
      screenSpaceRadius:false,
      aoRadius:.65,
      distanceFalloff:.9,
      intensity:1.65,
    });
  }

  setCamera(camera:PerspectiveCamera){
    this.ao.camera=camera;
  }

  override setSize(width:number,height:number){
    // The internal half-size targets round down.
    this.ao.setSize(Math.max(2,width),Math.max(2,height));
  }

  override render(renderer:WebGLRenderer,writeBuffer:WebGLRenderTarget,readBuffer:WebGLRenderTarget,
    deltaTime:number,maskActive:boolean){
    const xr=renderer.xr.enabled,autoClear=renderer.autoClear;
    this.ao.renderToScreen=this.renderToScreen;
    try{
      renderer.autoClear=true;
      this.ao.render(renderer,writeBuffer,readBuffer,deltaTime,maskActive);
    }finally{
      renderer.xr.enabled=xr;
      renderer.autoClear=autoClear;
    }
  }

  override dispose(){
    if(this.disposed)return;
    this.disposed=true;
    this.enabled=false;
    // N8AO 2.1.2 inherits Pass's empty dispose. Its scene and camera are
    // borrowed, while the beauty depth texture belongs to its target.
    const ao=this.ao;
    ao.beautyRenderTarget.dispose();
    ao.readTargetInternal.dispose();
    ao.writeTargetInternal.dispose();
    ao.accumulationRenderTarget.dispose();
    ao.depthDownsampleTarget.dispose();
    ao.bluenoise.dispose();
    // Atlas disposal releases the triangle geometry shared by all quads.
    ao.depthMipAtlas.dispose();
    ao.depthDownsampleQuad.material.dispose();
    ao.effectShaderQuad.material.dispose();
    ao.accumulationQuad.material.dispose();
    ao.standardCompositerMaterial.dispose();
    ao.neuralCompositerMaterial?.dispose();
    ao.standardDenoiseMaterial.dispose();
    ao.neuralDenoiseMaterial?.dispose();
  }
}
