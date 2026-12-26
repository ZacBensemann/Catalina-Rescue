import * as THREE from 'three';

type Pixels={data:Uint16Array,reflection:Uint16Array}|{error:string};

function panorama(data:Uint16Array,width:number){
  const texture=new THREE.DataTexture(data,width,width/2,THREE.RGBAFormat,THREE.HalfFloatType);
  texture.mapping=THREE.EquirectangularReflectionMapping;
  texture.colorSpace=THREE.LinearSRGBColorSpace;
  texture.flipY=true;
  texture.wrapS=texture.wrapT=THREE.ClampToEdgeWrapping;
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  texture.generateMipmaps=false;
  texture.needsUpdate=true;
  return texture;
}

// Own the panorama and reflections together, independently of mission scenes.
// The AbortSignal also identifies stale worker messages and queued GPU work.
export class PhotoEnvironment {
  private readonly renderer:THREE.WebGLRenderer;
  private request?:AbortController;
  private worker?:Worker;
  private cancelPending?:()=>void;
  private texture?:THREE.DataTexture;
  private target?:THREE.WebGLRenderTarget;

  constructor(renderer:THREE.WebGLRenderer){
    this.renderer=renderer;
  }

  enable(onReady:(texture:THREE.DataTexture,target:THREE.WebGLRenderTarget)=>void,onError:()=>void):void{
    this.dispose();
    const {signal}=this.request=new AbortController();
    const fail=()=>{
      if(signal.aborted)return;
      this.dispose();
      onError();
    };
    const idle=(work:()=>void)=>{
      const run=()=>{
        if(signal.aborted)return;
        this.cancelPending=undefined;
        try{
          if(this.renderer.getContext().isContextLost())return fail();
          work();
        }catch{fail();}
      };
      if(typeof requestIdleCallback==='function'){
        const handle=requestIdleCallback(run,{timeout:500});
        this.cancelPending=()=>cancelIdleCallback(handle);
      }else{
        const handle=setTimeout(run,16);
        this.cancelPending=()=>clearTimeout(handle);
      }
    };

    void fetch('/lighting/noordhoek_sunset_4k.hdr',{signal}).then(async response=>{
      if(!response.ok)throw new Error('Sky unavailable');
      const source=await response.arrayBuffer();
      if(signal.aborted)return;
      const worker=this.worker=new Worker(new URL('./PhotoDecode.worker.ts',import.meta.url),{type:'module'});
      worker.onerror=worker.onmessageerror=()=>{if(this.worker===worker)fail();};
      worker.onmessage=({data:pixels}:MessageEvent<Pixels>)=>{
        if(signal.aborted || this.worker!==worker)return;
        worker.terminate();
        this.worker=undefined;
        if(!pixels || typeof pixels!=='object' || 'error' in pixels || !(pixels.data instanceof Uint16Array) ||
           pixels.data.length!==2048*1024*4 || !(pixels.reflection instanceof Uint16Array) ||
           pixels.reflection.length!==1024*512*4)return fail();
        // Split the 16 MiB sky upload and reflection pass across idle slots.
        idle(()=>{
          const texture=this.texture=panorama(pixels.data,2048);
          this.renderer.initTexture(texture);
          if(signal.aborted)return;
          idle(()=>{
            const target=this.reflections(pixels.reflection);
            if(signal.aborted){target.dispose();return;}
            this.target=target;
            if(this.renderer.getContext().isContextLost())return fail();
            onReady(texture,target);
          });
        });
      };
      worker.postMessage(source,[source]);
    }).catch(fail);
  }

  private reflections(data:Uint16Array){
    // Three chooses cube width = panorama width / 4. Match the stock
    // 256-pixel MarineEnvironment so existing material programs stay valid.
    const renderer=this.renderer;
    const previous=renderer.getRenderTarget(),face=renderer.getActiveCubeFace(),mip=renderer.getActiveMipmapLevel();
    const xr=renderer.xr.enabled,autoClear=renderer.autoClear;
    const source=panorama(data,1024);
    let generator:THREE.PMREMGenerator|undefined;
    try{
      generator=new THREE.PMREMGenerator(renderer);
      return generator.fromEquirectangular(source);
    }finally{
      // PMREM normally restores these itself, except on a failed render.
      renderer.xr.enabled=xr;
      renderer.autoClear=autoClear;
      const interrupted=renderer.getRenderTarget();
      if(interrupted!==previous){
        renderer.setRenderTarget(previous,face,mip);
        interrupted?.dispose();
      }
      generator?.dispose();
      source.dispose();
    }
  }

  dispose():void{
    this.request?.abort();
    this.request=undefined;
    this.cancelPending?.();
    this.cancelPending=undefined;
    this.worker?.terminate();
    this.worker=undefined;
    this.texture?.dispose();
    this.texture=undefined;
    this.target?.dispose();
    this.target=undefined;
  }
}
