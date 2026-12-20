import {viewport} from './Viewport';
import type {PerspectiveCamera,Quaternion,Vector3} from 'three';
import {PhotoOrbit} from '../graphics/PhotoOrbit';
import {bindPhotoInput} from './PhotoInput';
import {createPhotoPanel} from './PhotoPanel';
import {saveFlightPhoto} from './PhotoSave';

interface PhotoSession {
  camera:PerspectiveCamera;
  model:string;
  center:Vector3;
  attitude:Quaternion;
  ground:(x:number,z:number)=>number;
  frame:()=>HTMLCanvasElement;
  capture:(save:()=>Promise<void>)=>Promise<void>;
}

/** On demand only. Saving must read the canvas in the same task as the draw. */
export function openPhoto({camera,model,center,attitude,ground,frame,capture}:PhotoSession){
  const dialog=createPhotoPanel();
  const orbit=new PhotoOrbit(camera,center,attitude,model,ground);
  const get=(id:string)=>dialog.querySelector<HTMLButtonElement>('#photo-'+id)!;
  const status=get('status');
  let pending=0;
  const draw=()=>{
    if(pending)cancelAnimationFrame(pending);
    pending=0;
    camera.aspect=viewport.width/Math.max(viewport.height,1);
    orbit.update();
    return frame();
  };
  const redraw=()=>{
    if(pending || !dialog.open)return;
    status.hidden=true;
    pending=requestAnimationFrame(()=>{
      if(!dialog.open)return;
      try{draw()}catch{dialog.close()}
    });
  };
  const unbind=bindPhotoInput(dialog,orbit,redraw);
  get('zoom-in').onclick=()=>{orbit.zoom(1.2);redraw()};
  get('zoom-out').onclick=()=>{orbit.zoom(1/1.2);redraw()};
  get('roll-left').onclick=()=>{orbit.roll(Math.PI/36);redraw()};
  get('roll-right').onclick=()=>{orbit.roll(-Math.PI/36);redraw()};
  get('reset').onclick=()=>{orbit.reset();redraw()};
  get('close').onclick=()=>dialog.close();
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  let saving=false;
  get('save').onclick=async()=>{
    if(saving)return;
    saving=true;
    try{
      await capture(()=>saveFlightPhoto(draw(),model));
      status.textContent='PNG download requested';
    }catch{
      status.textContent='Could not save. Try again.';
    }finally{
      saving=false;
      status.hidden=false;
    }
  };
  dialog.addEventListener('close',()=>{
    if(pending)cancelAnimationFrame(pending);
    window.removeEventListener('resize',redraw);
    window.visualViewport?.removeEventListener('resize',redraw);
    unbind();
    dialog.remove();
  },{once:true});
  document.body.append(dialog);
  dialog.showModal();
  window.addEventListener('resize',redraw);
  window.visualViewport?.addEventListener('resize',redraw);
  redraw();
}
