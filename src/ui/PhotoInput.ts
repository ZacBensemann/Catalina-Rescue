import type {PhotoOrbit} from '../graphics/PhotoOrbit';
import {bindOrbitInput} from './HangarInput.ts';

/** Use the same drag, pinch and touch-button handling as the aircraft viewer. */
export function bindPhotoInput(dialog:HTMLDialogElement,orbit:PhotoOrbit,redraw:()=>void):()=>void{
  const stage=dialog.querySelector<HTMLElement>('#photo-stage')!;
  const unbind=bindOrbitInput(dialog,stage,{
    rotate(dx,dy){orbit.rotate(dx,dy);redraw();},
    zoom(factor){orbit.zoom(factor);redraw();},
    roll(angle){orbit.roll(angle);redraw();},
    reset(){orbit.reset();redraw();}
  },'camera');
  // The controller sampler supplies signed stick travel multiplied by dt.
  function stick(event:Event){
    const delta=(event as CustomEvent<{x:number;y:number}>).detail;
    if(!dialog.open || !delta || !Number.isFinite(delta.x) || !Number.isFinite(delta.y) ||
       (!delta.x && !delta.y))return;
    orbit.rotate(2*delta.x,-2*delta.y);
    redraw();
  }
  function dispose(){
    dialog.removeEventListener('photo-orbit',stick);
    dialog.removeEventListener('close',dispose);
    unbind();
  }
  dialog.addEventListener('photo-orbit',stick);
  dialog.addEventListener('close',dispose);
  return dispose;
}
