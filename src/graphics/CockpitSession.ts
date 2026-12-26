import {Vector2, type WebGLRenderer} from 'three';

type State = 'starting' | 'active' | 'idle';
type Attempt = {
  session?:XRSession;
  binding:boolean;
  closing:boolean;
  enabled:boolean;
  error?:string;
  size?:Vector2;
  ratio?:number;
};

/** Seated VR only. The game owns the camera rig and renderer animation loop. */
export class CockpitSession {
  private renderer:WebGLRenderer;
  private onChange:(state:State,error?:string)=>void;
  private attempt?:Attempt;
  private presenting=false;

  constructor(renderer:WebGLRenderer,onChange:(state:State,error?:string)=>void){
    this.renderer=renderer;
    this.onChange=onChange;
  }

  get active(){return this.presenting;}

  start():void {
    if(this.attempt)return;
    if(globalThis.isSecureContext===false){
      this.onChange('idle','Open the game over HTTPS or localhost to use VR.');
      return;
    }
    const xr=globalThis.navigator?.xr;
    if(!xr?.requestSession){
      this.onChange('idle','Open the game in a WebXR browser with a VR headset connected.');
      return;
    }
    const attempt:Attempt={enabled:this.renderer.xr.enabled,binding:false,closing:false};
    this.attempt=attempt;
    this.onChange('starting');
    if(this.attempt===attempt)void this.enter(attempt,xr);
  }

  private async enter(attempt:Attempt,xr:XRSystem){
    try{
      // Request immediately within the click. Awaiting isSessionSupported first
      // would consume the user activation on some browsers.
      const session=await xr.requestSession('immersive-vr');
      if(this.attempt!==attempt){
        await session.end();
        return;
      }
      attempt.session=session;
      const manager=this.renderer.xr;
      // Three saves the canvas dimensions after makeXRCompatible. A rejection
      // before that point can otherwise leave a zero-size game canvas.
      attempt.size=this.renderer.getSize(new Vector2());
      attempt.ratio=this.renderer.getPixelRatio();
      manager.enabled=true;
      manager.setReferenceSpaceType('local');
      attempt.binding=true;
      const ready=manager.setSession(session);
      // Register after Three so the desktop render target is restored first.
      session.addEventListener('end',this.ended);
      session.addEventListener('visibilitychange',this.visibility);
      await ready;
      if(this.attempt!==attempt)return;
      attempt.binding=false;
      if(attempt.closing || session.visibilityState!=='visible'){
        this.close(attempt);
        return;
      }
      this.presenting=true;
    }catch(error){
      if(this.attempt!==attempt)return;
      attempt.binding=false;
      if(!attempt.closing)attempt.error=attempt.session?'Could not start the headset display.':
        error instanceof Error && (error.name==='SecurityError' || error.name==='NotAllowedError')
          ? 'VR permission was denied. Allow headset access and try again.'
          : 'VR unavailable. Check the headset and try again.';
      this.close(attempt);
      return;
    }
    this.onChange('active');
  }

  private visibility=()=>{
    // A desktop document can be hidden during an entirely visible XR session.
    if(this.attempt?.session?.visibilityState!=='visible')this.end();
  };

  private ended=()=>{
    if(this.attempt)this.finish(this.attempt);
  };

  end():void {
    const attempt=this.attempt;
    if(attempt && !attempt.closing)this.close(attempt);
  }

  private close(attempt:Attempt){
    attempt.closing=true;
    // Do not clear Three's session while it is obtaining the reference space.
    if(attempt.binding)return;
    if(!attempt.session){this.finish(attempt);return;}
    void this.exit(attempt,attempt.session);
  }

  private async exit(attempt:Attempt,session:XRSession){
    try{await session.end();}
    catch{attempt.error??='Headset connection lost.';}
    this.finish(attempt);
  }

  private finish(attempt:Attempt){
    if(this.attempt!==attempt)return;
    this.attempt=undefined;
    if(attempt.session){
      attempt.session.removeEventListener('end',this.ended);
      attempt.session.removeEventListener('visibilitychange',this.visibility);
      this.renderer.xr.enabled=attempt.enabled;
      this.renderer.xr.setReferenceSpaceType('local-floor');
      if(!this.presenting && attempt.size && attempt.ratio){
        this.renderer.setPixelRatio(attempt.ratio);
        this.renderer.setSize(attempt.size.x,attempt.size.y,false);
      }
    }
    this.presenting=false;
    this.onChange('idle',attempt.error);
  }
}
