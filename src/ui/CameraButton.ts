import {CONTROL_BINDINGS_EVENT,formatKeyCode,getEffectiveKey,loadControlBindings} from '../input/ControlBindings.ts';
import type {CameraMode} from '../types';

const labels:Record<CameraMode,string>={
  chase:'CHASE',fpv:'FPV',locked:'LOCKED',blister_gunner:'BLISTER',winch_cam:'WINCH',
};

function shortcut(){
  const code=getEffectiveKey(loadControlBindings(),'camera');
  return typeof code==='string' && code ? ' ('+formatKeyCode(code)+')' : '';
}

export class CameraButton {
  private readonly button:HTMLButtonElement;
  private suffix=shortcut();
  private mode?:CameraMode;
  private shownSuffix='';

  constructor(button:HTMLButtonElement,toggle:()=>void){
    this.button=button;
    button.style.touchAction='none';
    // A second finger on the camera while steering may never generate a click.
    // Activate on contact and ignore the compatibility click for that tap only.
    let touched=false;
    button.addEventListener('pointerdown',event=>{
      touched=event.pointerType==='touch';
      if(!touched || button.disabled)return;
      event.preventDefault();
      toggle();
    });
    button.addEventListener('click',event=>{
      const source=(event as PointerEvent).pointerType;
      if(source==='touch' || (!source && touched && event.detail>0))return;
      toggle();
    });
    // A mouse click should leave Space available to fire. A keyboard user who
    // tabs here can activate the button without also firing or toggling twice.
    button.addEventListener('mousedown',event=>event.preventDefault());
    button.addEventListener('keydown',event=>{
      if(event.key===' ' || event.key==='Enter')event.stopPropagation();
    });
    window.addEventListener(CONTROL_BINDINGS_EVENT,()=>{
      this.suffix=shortcut();
      if(this.mode)this.update(this.mode);
    });
  }

  update(mode:CameraMode){
    const suffix=document.documentElement.classList.contains('touch-flight')?'':this.suffix;
    if(this.mode===mode && this.shownSuffix===suffix)return;
    this.mode=mode;
    this.shownSuffix=suffix;
    this.button.textContent=labels[mode]+suffix;
    this.button.setAttribute('aria-label','Change camera, current view '+labels[mode]+suffix);
  }
}
