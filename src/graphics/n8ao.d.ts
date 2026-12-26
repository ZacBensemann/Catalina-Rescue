// N8AO 2.1.2 ships JavaScript only. Include the resources ContactPass owns.
declare module 'n8ao' {
  import type {DataTexture,PerspectiveCamera,Scene,ShaderMaterial,WebGLRenderTarget} from 'three';
  import {Pass} from 'three/examples/jsm/postprocessing/Pass.js';

  export class N8AOPass extends Pass {
    constructor(scene:Scene,camera:PerspectiveCamera,width:number,height:number);
    scene:Scene;
    camera:PerspectiveCamera;
    autoDetectTransparency:boolean;
    configuration:{
      transparencyAware:boolean;
      halfRes:boolean;
      depthMips:boolean;
      accumulate:boolean;
      gammaCorrection:boolean;
      screenSpaceRadius:boolean;
      aoRadius:number;
      distanceFalloff:number;
      intensity:number;
    };
    setQualityMode(mode:'Performance'):void;
    beautyRenderTarget:WebGLRenderTarget;
    readTargetInternal:WebGLRenderTarget;
    writeTargetInternal:WebGLRenderTarget;
    accumulationRenderTarget:WebGLRenderTarget;
    depthDownsampleTarget:WebGLRenderTarget;
    bluenoise:DataTexture;
    depthMipAtlas:{dispose():void};
    depthDownsampleQuad:{material:ShaderMaterial};
    effectShaderQuad:{material:ShaderMaterial};
    accumulationQuad:{material:ShaderMaterial};
    standardCompositerMaterial:ShaderMaterial;
    neuralCompositerMaterial:ShaderMaterial|null;
    standardDenoiseMaterial:ShaderMaterial;
    neuralDenoiseMaterial:ShaderMaterial|null;
  }
}
