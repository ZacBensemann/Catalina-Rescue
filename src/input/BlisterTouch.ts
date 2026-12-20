/** Relative drag on the flight canvas, separate from the pilot and fire controls. */
export class BlisterTouch {
  x=0;
  y=0;
  private readonly canvas:HTMLCanvasElement;
  private listeners?:AbortController;
  private touchAction='';
  private pointer?:number;
  private lastX=0;
  private lastY=0;
  private gain=0;
  private downAt=0;
  private dragged=false;
  private previousTap?:{x:number;y:number;at:number};

  constructor(canvas:HTMLCanvasElement){this.canvas=canvas;}

  setActive(on:boolean){
    if(on===!!this.listeners)return;
    const canvas=this.canvas;
    if(!on){
      this.listeners?.abort();
      this.listeners=undefined;
      this.reset();
      canvas.style.touchAction=this.touchAction;
      return;
    }
    this.touchAction=canvas.style.touchAction;
    canvas.style.touchAction='none';
    this.listeners=new AbortController();
    const options={signal:this.listeners.signal};
    canvas.addEventListener('pointerdown',this.down,options);
    canvas.addEventListener('pointermove',this.move,options);
    canvas.addEventListener('pointerup',this.up,options);
    canvas.addEventListener('pointercancel',this.cancel,options);
    canvas.addEventListener('lostpointercapture',this.cancel,options);
    window.addEventListener('blur',this.reset,options);
    document.addEventListener('visibilitychange',this.reset,options);
  }

  private down=(e:PointerEvent)=>{
    if(e.target!==this.canvas || e.pointerType!=='touch')return;
    // Suppress synthetic mouse fire. A pilot may already have a finger
    // on the stick, so the aiming touch need not be the primary pointer.
    e.preventDefault();
    if(this.pointer!==undefined)return;
    try{this.canvas.setPointerCapture(e.pointerId);}catch{return;}
    this.pointer=e.pointerId;
    this.lastX=e.clientX;
    this.lastY=e.clientY;
    this.downAt=e.timeStamp;
    this.dragged=false;
    const {width,height}=this.canvas.getBoundingClientRect();
    this.gain=1/Math.max(120,.5*Math.min(width,height));
  };

  private move=(e:PointerEvent)=>{
    if(e.pointerId!==this.pointer)return;
    const dx=e.clientX-this.lastX,dy=e.clientY-this.lastY;
    if(!this.dragged && dx*dx+dy*dy<=25)return;
    this.dragged=true;
    this.previousTap=undefined;
    // Integrate deltas so reversing at a traverse limit responds immediately.
    this.x=Math.max(-1,Math.min(1,this.x+dx*this.gain));
    this.y=Math.max(-1,Math.min(1,this.y-dy*this.gain));
    this.lastX=e.clientX;
    this.lastY=e.clientY;
  };

  private up=(e:PointerEvent)=>{
    if(e.pointerId!==this.pointer)return;
    this.move(e);
    const tap=this.previousTap;
    this.previousTap=undefined;
    if(!this.dragged && e.timeStamp-this.downAt<=240){
      if(tap && this.downAt-tap.at<=320 && Math.hypot(tap.x-e.clientX,tap.y-e.clientY)<=24){
        this.x=this.y=0;
      }else this.previousTap={x:e.clientX,y:e.clientY,at:e.timeStamp};
    }
    this.release();
  };

  private release(){
    const id=this.pointer;
    this.pointer=undefined;
    if(id!==undefined && this.canvas.hasPointerCapture(id))this.canvas.releasePointerCapture(id);
  }

  private cancel=(e:PointerEvent)=>{
    if(e.pointerId!==this.pointer)return;
    this.previousTap=undefined;
    this.release();
  };

  private reset=()=>{
    this.release();
    this.previousTap=undefined;
    this.x=this.y=0;
  };

  dispose(){this.setActive(false);}
}
