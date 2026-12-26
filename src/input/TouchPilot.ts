import './touch-pilot.css';
import {bindTouchLayout} from './TouchEditor';
import type {PilotInput} from '../types';

/** Local axes only. No key emulation or dependency on the crew relay. */
export class TouchPilot {
  private stick=-1;
  private pitch=0;
  private roll=0;
  private held=new Map<number,string>();
  private dropPointer=-1;
  private knob: HTMLElement;
  private action: HTMLButtonElement;
  private mark: HTMLButtonElement;
  private navigating=false;
  private pad=document.createElement('div');
  constructor(flaps:()=>number,nextDestination?:()=>void){
    this.pad.id='touch-pilot';
    this.pad.innerHTML=`
      <div id="touch-power">
        <button data-input="reduce" aria-label="Reduce power">−</button>
        <button data-input="add" aria-label="Add power">+</button>
        <button data-input="left" aria-label="Left rudder">◀</button>
        <button data-input="right" aria-label="Right rudder">▶</button>
        <button data-input="ground" hidden></button>
      </div>
      <button id="touch-flaps" data-control="flaps">Flaps</button>
      <button id="touch-fire" data-input="fire" aria-label="Hold to fire forward" hidden>Fire</button>
      <button type="button" id="touch-mark" data-control="mark" aria-label="Mark a target for the crew" hidden>MARK</button>
      <div id="touch-stick" data-control="stick" aria-label="Drag sideways to bank, pull down to climb"><i></i></div>`;
    for(const input of this.pad.querySelectorAll<HTMLElement>('[data-input]')){
      input.dataset.control=input.dataset.input;
    }
    document.querySelector('#hud-root')!.append(this.pad);
    const flap=this.pad.querySelector<HTMLButtonElement>('#touch-flaps')!;
    flap.onclick=()=>{flap.textContent='Flaps '+Math.round(flaps()*100)+'%';};
    flap.onmousedown=e=>e.stopPropagation();
    const stick=this.pad.querySelector<HTMLElement>('#touch-stick')!;
    this.knob=stick.querySelector('i')!;
    this.fire=this.pad.querySelector('#touch-fire')!;
    this.mark=this.pad.querySelector('#touch-mark')!;
    // These actions are mutually exclusive. Keep the saved "mark" placement
    // across flight types, including layouts made before NAV was available.
    this.mark.onpointerdown=e=>e.stopPropagation();
    this.mark.onmousedown=e=>e.stopPropagation();
    this.mark.onclick=()=>{
      if(this.mark.hidden)return;
      if(this.navigating)nextDestination?.();
      else window.dispatchEvent(new Event('crew-mark'));
    };
    this.action=this.pad.querySelector<HTMLButtonElement>('[data-input=ground]')!;
    const move=(e:PointerEvent)=>{
      if(e.pointerId!==this.stick)return;
      const box=stick.getBoundingClientRect(),r=box.width*.35;
      const x=(e.clientX-box.left-box.width/2)/r,y=(e.clientY-box.top-box.height/2)/r;
      const len=Math.max(1,Math.hypot(x,y));
      this.roll=x/len;
      this.pitch=y/len;
      this.knob.style.transform='translate('+this.roll*100+'%,'+this.pitch*100+'%)';
    };
    this.pad.onpointerdown=e=>{
      e.preventDefault();
      const target=e.target as HTMLElement;
      if(target.hidden || (target===stick ? this.stick!==-1 : !target.dataset.input))return;
      // A cancelled touch may already be gone before capture is established.
      try{target.setPointerCapture(e.pointerId);}catch{return;}
      if(target===stick) {
        this.stick=e.pointerId;
        move(e);
      } else if(target.dataset.input){
        this.held.set(e.pointerId,target.dataset.input);
        // A short tap can finish entirely between two simulation updates.
        if(target===this.fire && this.fire.textContent==='Drop')this.dropPointer=e.pointerId;
      }
    };
    this.pad.onpointermove=move;
    this.pad.onlostpointercapture=this.pad.onpointercancel=this.pad.onpointerup=e=>{
      if(this.stick===e.pointerId)this.center();
      if(e.type==='pointercancel' && this.dropPointer===e.pointerId)this.dropPointer=-1;
      this.held.delete(e.pointerId);
    };
    window.addEventListener('blur',()=>this.reset());
    document.addEventListener('visibilitychange',()=>this.reset());
    bindTouchLayout(this.pad,()=>{this.held.clear();this.dropPointer=-1;this.center();});
  }
  private center(){
    this.stick=-1;
    this.roll=this.pitch=0;
    this.knob.style.transform='';
  }
  reset(){
    this.held.clear();
    this.dropPointer=-1;
    this.fire.hidden=true;
    this.mark.hidden=true;
    this.center();
    this.pad.querySelector('#touch-flaps')!.textContent='Flaps';
  }
  markAvailable(active:boolean,navigation=false){
    if(this.navigating!==navigation){
      this.navigating=navigation;
      this.mark.id=navigation?'touch-destination':'touch-mark';
      this.mark.textContent=navigation?'NAV':'MARK';
      this.mark.setAttribute('aria-label',navigation?'Next destination':'Mark a target for the crew');
    }
    active=active || navigation;
    if(this.mark.hidden===active)this.mark.hidden=!active;
  }
  ground(running:boolean,parked:boolean,grounded:boolean){
    const label=!running?'Start engine':parked?'Release brake':grounded?'Brake':'';
    this.action.hidden=!label;
    if(this.action.textContent!==label)this.action.textContent=label;
    return this.has('ground');
  }
  private fire:HTMLButtonElement;
  trigger(available:boolean,label:'Fire'|'Drop'='Fire'){
    const tapped=label==='Drop' && this.dropPointer!==-1;
    this.dropPointer=-1;
    if(this.fire.textContent!==label){
      this.fire.textContent=label;
      this.fire.setAttribute('aria-label',label==='Drop'?'Drop water':'Hold to fire forward');
    }
    if(this.fire.hidden===available){
      this.fire.hidden=!available;
      // A seat change can hide Fire without ending the touch. Re-arming
      // requires a fresh press, while other fingers keep steering.
      if(!available)for(const [id,key] of this.held){
        if(key!=='fire')continue;
        this.held.delete(id);
        if(this.fire.hasPointerCapture(id))this.fire.releasePointerCapture(id);
      }
    }
    return available && (tapped || this.has('fire'));
  }
  private has(key:string){for(const value of this.held.values())if(value===key)return true;return false;}
  blend(input:PilotInput,inverted:boolean){
    if(this.stick>=0){
      input.pitch=this.pitch*(inverted?-1:1);
      input.roll=this.roll;
    }
    const yaw=Number(this.has('right'))-Number(this.has('left'));
    if(yaw)input.yaw=yaw;
    const power=Number(this.has('add'))-Number(this.has('reduce'));
    if(power){input.useAbsoluteThrottle=false;input.throttleDelta=power;}
  }
}
