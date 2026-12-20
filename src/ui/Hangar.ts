import {bindHangarPaint} from './HangarPaint';
import type {MissionConfig} from '../types';
import {careerRank} from '../game/Career';
import {readCareer} from '../game/PilotLog';
import {getLivery} from '../game/Livery';
import {HangarView} from '../graphics/HangarView';
import {aircraft} from './DispatchPlate';
import {bindHangarInput} from './HangarInput';
import {createHangarPanel} from './HangarPanel';

const fleet=Object.keys(aircraft) as NonNullable<MissionConfig['model']>[];
const pad=(n:number)=>String(n).padStart(2,'0');

// Browsing never updates the flight plan or the pilot's saved kit.
export function openHangar(selected:string):void {
  const dialog=createHangarPanel();
  const get=(id:string)=>dialog.querySelector<HTMLElement>('#hangar-'+id)!;
  const xp=careerRank(readCareer()).xp;
  let paint=getLivery(xp);
  const status=get('status');
  let index=Math.max(0,fleet.findIndex(id=>id===selected));
  let view:HangarView|undefined;
  get('close').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    dialog.remove();
    view?.dispose();
  },{once:true});
  const fail=()=>{
    status.hidden=false;
    status.textContent='3D preview unavailable. Close the hangar and try again.';
    dialog.querySelectorAll<HTMLButtonElement>('footer button').forEach(b=>b.disabled=true);
  };
  const show=(step:number)=>{
    index=(index+step+fleet.length)%fleet.length;
    const id=fleet[index];
    get('index').textContent=pad(index+1)+' / '+pad(fleet.length);
    get('name').textContent=aircraft[id].name;
    get('code').textContent=aircraft[id].code;
    try{
      view?.select(id,paint);
      status.hidden=true;
    }catch{fail()}
  };
  get('prev').onclick=()=>show(-1);
  get('next').onclick=()=>show(1);
  get('zoom-in').onclick=()=>view?.zoom(1.2);
  get('zoom-out').onclick=()=>view?.zoom(1/1.2);
  get('reset').onclick=()=>view?.reset();
  const modes=dialog.querySelectorAll<HTMLButtonElement>('[data-view]');
  modes.forEach(button=>button.onclick=()=>{
    view?.setCockpit(button.dataset.view==='cockpit');
    modes.forEach(b=>b.setAttribute('aria-pressed',String(b===button)));
  });
  document.body.append(dialog);
  dialog.showModal();
  try{
    view=new HangarView(get('stage'));
    bindHangarInput(dialog,view);
    dialog.addEventListener('keydown',e=>e.stopPropagation());
    bindHangarPaint(dialog,paint,xp,choice=>{
      paint=choice;
      show(0);
    });
    show(0);
  }catch{fail()}
}
