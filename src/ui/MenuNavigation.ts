import {MenuPad, menuButtonDown, menuDeviceRole, type MenuPadEvent} from '../input/MenuPad';
import {decodePovHat} from '../input/ControllerDrivers';
import {menuTargets, moveMenuFocus, focusMenuTarget} from './MenuFocus';
import {MenuHints} from './MenuHints';
import {MenuEdit} from './MenuEdit';
import {MenuKeyboard} from './MenuKeyboard';

export function installMenuNavigation(){
  if(!navigator.getGamepads)return;
  const sampler=new MenuPad(), hints=new MenuHints(), edit=new MenuEdit(), keyboard=new MenuKeyboard();
  const lobby=document.getElementById('lobby-root')!;
  let root:HTMLElement|null=null, last:HTMLElement|null=null;
  let device:number|undefined;
  let hangarInput:MenuPadEvent['kind']|undefined;
  let identity="";
  const kitReady=new Map<number,{id:string; mapping:string}>();
  // During a loss replay the pilot may still be holding the flight stick.
  // Read only a fresh D-pad or hat press, never a flight axis or trigger.
  function cycleKit(panel:HTMLElement,pads:readonly (Gamepad|null)[]){
    for(const index of kitReady.keys())if(!pads[index]?.connected)kitReady.delete(index);
    let action:string|undefined;
    for(const pad of pads){
      if(!pad?.connected)continue;
      const role=menuDeviceRole(pad);
      if(!role)continue;
      let x=0,y=0;
      if(role==='pad'){
        x=Number(menuButtonDown(pad,15))-Number(menuButtonDown(pad,14));
        y=Number(menuButtonDown(pad,13))-Number(menuButtonDown(pad,12));
      }else{
        const raw=pad.axes[role==='yoke' && pad.axes.length===3?2:9];
        if(raw){
          const hat=decodePovHat(raw);
          x=hat.x;
          y=-hat.y;
        }
      }
      const ready=kitReady.get(pad.index);
      if(!x && !y){
        if(ready?.id!==pad.id || ready.mapping!==pad.mapping)
          kitReady.set(pad.index,{id:pad.id,mapping:pad.mapping});
        continue;
      }
      kitReady.delete(pad.index);
      if(ready?.id===pad.id && ready.mapping===pad.mapping)
        action??=y ? (y>0?'weapon-next':'weapon-prev') : (x>0?'model-next':'model-prev');
    }
    if(action)panel.querySelector<HTMLButtonElement>(`[data-kit="${action}"]`)?.click();
  }
  const shown=(el:HTMLElement|null)=>el && !el.hidden && !el.classList.contains('hidden');
  function current():HTMLElement|null{
    // A modal may be opened on top of another modal, including the remapper.
    const modal=document.activeElement?.closest('dialog[open]') ?? document.querySelector('dialog[open]');
    if(modal instanceof HTMLDialogElement){
      if(modal.id==='control-remapper' && !document.getElementById('remap-banner')?.hidden)return null;
      if(modal.id==='crew-link' && modal.querySelector<HTMLElement>('#link-pad')?.getClientRects().length)return null;
      return modal;
    }
    if(shown(lobby))return lobby;
    if(!shown(document.getElementById('hud-root')))return null;
    for(const id of ['arena-results','hud-end-modal','respawn-kit']){
      const el=document.getElementById(id);
      if(shown(el))return el;
    }
    return null;
  }
  function clear(rollback=false){
    hangarInput=undefined;
    kitReady.clear();
    if(rollback && edit.active?.isConnected)edit.handle('back');
    edit.reset();
    keyboard.reset();
    hints.hide();
    device=undefined;
    last=null;
  }
  function first(targets:HTMLElement[]){
    return targets.find(t=>t.id==='hangar-next') ??
      targets.find(t=>t.matches('.resume-note')) ??
      targets.find(t=>t.matches('[data-sortie][aria-pressed=true]')) ?? targets[0];
  }
  function route(scope:HTMLElement,{action,kind,index}:MenuPadEvent){
    device=index;
    const wasEditing=!!edit.active || keyboard.active;
    const choices=menuTargets(scope);
    const focused=document.activeElement;
    const selected=focused instanceof HTMLElement && choices.includes(focused)?focused:null;
    if(keyboard.active){
      if(action!=='start')keyboard.handle(action);
    }else if(edit.active){
      if(action!=='start')edit.handle(action);
    }else if(action==='back'){
      if(scope instanceof HTMLDialogElement){
        const cancel=scope.querySelector<HTMLButtonElement>('#hangar-close,.profile-editor:not([hidden]) #profile-cancel');
        if(cancel)cancel.click();else scope.close();
      }else choices.find(t=>t.matches('#btn-back,.resume-note,#arena-lobby,#btn-end-lobby'))?.click();
    }else if(action==='start'){
      if(scope===lobby)choices.find(t=>t.matches('.resume-note,#btn-run,#btn-launch'))?.click();
    }else if(action==='accept'){
      if(!selected){
        const target=first(choices);
        if(target)focusMenuTarget(target);
      }else if(!edit.begin(selected) && !(selected instanceof HTMLInputElement && keyboard.begin(selected,kind))){
        if(selected.id==='btn-hangar')hangarInput=kind;
        selected.click();
      }
    }else{
      const next=!selected ? first(choices) : moveMenuFocus(scope,selected,action);
      if(next)focusMenuTarget(next);
    }
    const next=current();
    if(!next || next.id==='respawn-kit'){clear();return;}
    if(next!==scope || wasEditing!==(!!edit.active || keyboard.active))sampler.reset();
    if(next!==scope){
      root=next;
      edit.reset();
      hangarInput=undefined;
      const targets=menuTargets(next);
      if(next.id==='hangar' || !targets.some(t=>t===document.activeElement)){
        const target=scope.id==='hangar' ? targets.find(t=>t.id==='btn-hangar')??first(targets) : first(targets);
        if(target)focusMenuTarget(target);
      }
    }
    last=document.activeElement instanceof HTMLElement?document.activeElement:null;
    if(keyboard.active)hints.hide();else hints.show(next,kind,!!edit.active);
  }
  function frame(time:number){
    requestAnimationFrame(frame);
    if(document.hidden)return;
    const next=current();
    // The 3D viewer loads on demand. Consume held controls until it opens
    // or loading fails, so Start cannot launch a flight during the import.
    if(next===lobby && document.getElementById('btn-hangar')?.getAttribute('aria-busy')==='true'){
      sampler.reset();
      return;
    }
    const entry=next?.id==='hangar'?hangarInput:undefined;
    hangarInput=undefined;
    if(next!==root){
      if(entry && next){
        // Pointer and keyboard users keep the stage's autofocus. A pilot
        // using a controller can immediately browse with a fresh trigger.
        const target=first(menuTargets(next));
        if(target)focusMenuTarget(target);
        last=target??null;
        hints.show(next,entry,false);
      }else clear();
      sampler.reset();
      root=next;
    }
    if(!next)return;
    let pads;
    try{pads=navigator.getGamepads();}catch{return;}
    if(next.id==='respawn-kit'){
      cycleKit(next,pads);
      return;
    }
    if(device!==undefined && (!pads[device]?.connected || pads[device]?.id!==identity))clear(true);
    if(last && !last.isConnected && !keyboard.active){
      const targets=menuTargets(next);
      const target=targets.find(t=>!!last?.id && t.id===last.id) ?? first(targets);
      if(target)focusMenuTarget(target);
      last=target??null;
    }
    const event=sampler.poll(pads,time);
    if(event){
      identity=pads[event.index]?.id??'';
      route(next,event);
    }
  }
  function reset(){
    clear(true);
    sampler.reset();
  }
  window.addEventListener('blur',reset);
  document.addEventListener('visibilitychange',reset);
  for(const name of ['pointerdown','keydown'])window.addEventListener(name,event=>{
    if(keyboard.active && event.target instanceof Element && event.target.closest('#menu-keyboard'))return;
    if(device!==undefined)reset();
  },true);
  requestAnimationFrame(frame);
}
