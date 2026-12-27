type LookInput={x:number,y:number,rear?:boolean};
type Drag={id:number,x:number,y:number};
const limit=Math.PI*89/180;
const clamp=(v:number,max=1)=>Math.max(-max,Math.min(max,v));

/** Head movement only. The jumper and the flight controls keep their heading.
 * Horizontal angles are radians to the right. Vertical travel is a fraction
 * of the distance from the current dive or glide sightline to either pole. */
export class JumpLook {
  yaw=0;
  private tilt=0;
  private rear=0;
  private heading=0;
  private elevation=0;
  private linger=0;
  private drag?:Drag;
  private events=new AbortController();
  private stage?:HTMLElement;
  private touchAction='';

  constructor(stage=globalThis.document?.getElementById('flight-screen')){
    if(!stage)return;
    this.stage=stage;
    const {signal}=this.events;
    const view=stage.ownerDocument.defaultView;
    this.touchAction=stage.style.touchAction;
    stage.style.touchAction='none';
    // Listen above the canvas so non-interactive HUD overlays are harmless.
    // A second finger may already be steering on the separate jump panel.
    stage.addEventListener('pointerdown',e=>{
      if(e.button!==0 || e.defaultPrevented || this.drag)return;
      if((e.target as Element).closest(
        'button,a,input,select,label,textarea,dialog,[contenteditable],[role="button"],#touch-pilot,#lobby-root,.flight-map'
      ))return;
      this.drag={id:e.pointerId,x:e.clientX,y:e.clientY};
      this.heading=this.yaw;
      this.elevation=this.tilt;
      e.preventDefault();
      // The pointer can already be up on a busy frame. The window still
      // receives movement and release if capture is unavailable.
      try{stage.setPointerCapture(e.pointerId);}catch{}
    },{signal});
    const end=(e:PointerEvent)=>{
      if(e.pointerId===this.drag?.id)this.release();
    };
    view?.addEventListener('pointermove',e=>{
      const d=this.drag;
      if(!d || d.id!==e.pointerId)return;
      if(e.pointerType==='mouse' && !(e.buttons&1)){this.release();return;}
      this.orbit((e.clientX-d.x)*2*Math.PI/Math.max(240,stage.clientWidth),
        (d.y-e.clientY)*2.6/Math.max(200,stage.clientHeight));
      d.x=e.clientX;
      d.y=e.clientY;
      this.linger=.48;
    },{signal});
    view?.addEventListener('pointerup',end,{signal});
    view?.addEventListener('pointercancel',end,{signal});
    stage.addEventListener('lostpointercapture',end,{signal});
    view?.addEventListener('blur',()=>this.reset(),{signal});
    stage.ownerDocument.addEventListener('visibilitychange',()=>this.reset(),{signal});
  }

  private release(){
    const id=this.drag?.id;
    this.drag=undefined;
    if(id!==undefined && this.stage?.hasPointerCapture(id))this.stage.releasePointerCapture(id);
  }

  private orbit(dx:number,dy:number){
    this.heading=clamp(this.heading+dx,Math.PI);
    this.elevation=clamp(this.elevation+dy);
  }

  update(dt:number,input?:LookInput){
    const elapsed=Math.min(.1,Math.max(dt,0));
    const x=input?.x??0,y=input?.y??0;
    const rear=!!input?.rear;
    if(!this.drag && (x || y)){
      this.orbit(clamp(x)*3.45*elapsed,clamp(y)*1.65*elapsed);
      this.linger=.32;
    }
    if(this.drag)this.linger=.48;
    else this.linger=Math.max(0,this.linger-elapsed);
    const active=this.linger>0;
    if(!active)this.heading=this.elevation=0;
    // Rear peek faces the horizon even during a steep dive. Start the
    // rotation on the nearer side and return to the held view on release.
    const target=rear?(this.yaw<0?-Math.PI:Math.PI):this.heading;
    const response=1-Math.exp(-(active || rear?16:6)*elapsed);
    this.yaw+=(target-this.yaw)*response;
    this.tilt+=(this.elevation-this.tilt)*response;
    this.rear+=(Number(rear)-this.rear)*response;
  }

  pitch(base:number){
    const neutral=clamp(base,limit)*(1-this.rear);
    return neutral*(1-Math.abs(this.tilt))+this.tilt*limit;
  }

  reset(){
    this.release();
    this.heading=this.elevation=this.yaw=this.tilt=this.linger=this.rear=0;
  }

  dispose(){
    this.events.abort();
    this.reset();
    if(this.stage)this.stage.style.touchAction=this.touchAction;
    this.stage=undefined;
  }
}
