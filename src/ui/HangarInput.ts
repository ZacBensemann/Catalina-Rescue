import type {HangarView} from '../graphics/HangarView';

type Contact = {id:number;x:number;y:number};
type OrbitControls = Pick<HangarView,'rotate'|'zoom'|'reset'> & {roll?:(angle:number)=>void};

export function bindHangarInput(dialog:HTMLDialogElement,view:HangarView):()=>void {
  const stage=dialog.querySelector<HTMLElement>('#hangar-stage')!;
  return bindOrbitInput(dialog,stage,view,'aircraft');
}

/** One binding per dialog opening. Capture on the stage, never on its controls. */
export function bindOrbitInput(dialog:HTMLDialogElement,stage:HTMLElement,view:OrbitControls,
  arrows:'aircraft'|'camera'):()=>void {
  const events=new AbortController();
  const {signal}=events;
  const touchAction=stage.style.touchAction;
  stage.style.touchAction='none';
  let first:Contact|undefined, second:Contact|undefined;
  let yaw=0,pitch=0;

  function release(contact?:Contact){
    if(contact && stage.hasPointerCapture(contact.id))stage.releasePointerCapture(contact.id);
  }
  function cancel(){
    const a=first,b=second;
    first=second=undefined;
    release(a);release(b);
    delete stage.dataset.dragging;
  }
  function dispose(){
    if(signal.aborted)return;
    events.abort();
    cancel();
    stage.style.touchAction=touchAction;
  }
  function end(e:PointerEvent){
    if(first?.id===e.pointerId)first=second;
    else if(second?.id!==e.pointerId)return;
    second=undefined;
    if(!first)delete stage.dataset.dragging;
  }
  function control(target:EventTarget|null){
    return target instanceof Element && target.closest('input,select,textarea,[contenteditable="true"]');
  }
  stage.addEventListener('pointerdown',e=>{
    if(!dialog.open || e.button!==0 || second || first?.id===e.pointerId || control(e.target) ||
      (e.target instanceof Element && e.target.closest('button,a')))return;
    e.preventDefault();
    const contact={id:e.pointerId,x:e.clientX,y:e.clientY};
    if(first)second=contact;
    else {
      first=contact;
      yaw=-2*Math.PI/Math.max(320,stage.clientWidth);
      pitch=Math.PI/Math.max(320,stage.clientHeight);
      stage.dataset.dragging='true';
      stage.focus({preventScroll:true});
    }
    // A pointer may have ended before delivery. Window listeners still
    // handle movement and release when capture isn't available.
    try {stage.setPointerCapture(e.pointerId);} catch {}
  },{signal});
  window.addEventListener('pointermove',e=>{
    if(!first || !dialog.open)return;
    const p=first.id===e.pointerId ? first : second?.id===e.pointerId ? second : undefined;
    if(!p)return;
    if(e.pointerType==='mouse' && !(e.buttons&1)){end(e);return;}
    const dx=e.clientX-p.x,dy=e.clientY-p.y;
    if(!dx && !dy)return;
    const other=p===first ? second : first;
    if(other){
      const before=Math.hypot(p.x-other.x,p.y-other.y);
      const after=Math.hypot(e.clientX-other.x,e.clientY-other.y);
      // Crossing fingers can momentarily coincide. Skip the singular step.
      if(before>=6 && after>=6)view.zoom(after/before);
    }else view.rotate(dx*yaw,dy*pitch);
    // Keep both positions current so lifting either finger resumes a smooth drag.
    p.x=e.clientX;p.y=e.clientY;
  },{signal});
  window.addEventListener('pointerup',end,{signal});
  window.addEventListener('pointercancel',end,{signal});
  stage.addEventListener('lostpointercapture',end,{signal});
  window.addEventListener('blur',cancel,{signal});
  stage.addEventListener('wheel',e=>{
    if(!dialog.open || control(e.target))return;
    e.preventDefault();
    e.stopPropagation();
    const unit=e.deltaMode===1 ? 16 : e.deltaMode===2 ? 240 : 1;
    const amount=e.deltaY*unit*(e.ctrlKey ? .01 : .002);
    if(amount)view.zoom(Math.exp(-Math.max(-.5,Math.min(.5,amount))));
  },{signal,passive:false});
  // Chromium can consume the first click following a fast touch orbit.
  // Handle a single tap released over its original button, suppressing the
  // compatibility click. Leave scrolling, pinching and assistive clicks alone.
  let tap:Touch|undefined;
  dialog.addEventListener('touchstart',e=>{
    tap=e.touches.length===1?e.touches[0]:undefined;
  },{signal,passive:true});
  dialog.addEventListener('touchend',e=>{
    const start=tap, end=e.changedTouches[0];
    tap=undefined;
    if(!start || !end || !e.cancelable || start.identifier!==end.identifier ||
       Math.hypot(start.clientX-end.clientX,start.clientY-end.clientY)>10)return;
    const button=start.target instanceof Element ? start.target.closest('button') : null;
    if(button && button.contains(document.elementFromPoint(end.clientX,end.clientY))){
      e.preventDefault();
      button.click();
    }
  },{signal,passive:false});
  dialog.addEventListener('keydown',e=>{
    if(!dialog.open || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || control(e.target))return;
    const step=arrows==='camera' ? -Math.PI/24 : Math.PI/24;
    switch(e.key){
      case 'ArrowLeft': view.rotate(step,0);break;
      case 'ArrowRight': view.rotate(-step,0);break;
      case 'ArrowUp': view.rotate(0,-step);break;
      case 'ArrowDown': view.rotate(0,step);break;
      case '+': case '=': view.zoom(1.12);break;
      case '-': case '_': view.zoom(1/1.12);break;
      case 'q': case 'Q': case 'e': case 'E':
        if(!view.roll)return;
        view.roll(e.key.toLowerCase()==='q' ? Math.PI/36 : -Math.PI/36);
        break;
      case 'r': case 'R': if(!e.repeat)view.reset();break;
      default:return;
    }
    e.preventDefault();
    e.stopPropagation();
  },{signal});
  dialog.addEventListener('close',dispose,{signal});
  return dispose;
}
