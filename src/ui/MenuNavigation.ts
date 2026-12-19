import {MenuPad, type MenuPadEvent} from '../input/MenuPad';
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
  let identity="";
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
    for(const id of ['arena-results','hud-end-modal']){
      const el=document.getElementById(id);
      if(shown(el))return el;
    }
    return null;
  }
  function clear(rollback=false){
    if(rollback && edit.active?.isConnected)edit.handle('back');
    edit.reset();
    keyboard.reset();
    hints.hide();
    device=undefined;
    last=null;
  }
  function first(targets:HTMLElement[]){
    return targets.find(t=>t.matches('.resume-note')) ??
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
        const cancel=scope.querySelector<HTMLButtonElement>('.profile-editor:not([hidden]) #profile-cancel');
        if(cancel)cancel.click();else scope.close();
      }else choices.find(t=>t.matches('#btn-back,.resume-note,#arena-lobby,#btn-end-lobby'))?.click();
    }else if(action==='start'){
      if(scope===lobby)choices.find(t=>t.matches('.resume-note,#btn-run,#btn-launch'))?.click();
    }else if(action==='accept'){
      if(!selected){
        const target=first(choices);
        if(target)focusMenuTarget(target);
      }else if(!edit.begin(selected) && !(selected instanceof HTMLInputElement && keyboard.begin(selected,kind))){
        selected.click();
      }
    }else{
      const next=!selected ? first(choices) : moveMenuFocus(scope,selected,action);
      if(next)focusMenuTarget(next);
    }
    const next=current();
    if(!next){clear();return;}
    if(next!==scope || wasEditing!==(!!edit.active || keyboard.active))sampler.reset();
    if(next!==scope){
      root=next;
      edit.reset();
      const targets=menuTargets(next);
      if(!targets.some(t=>t===document.activeElement)){
        const target=first(targets);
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
    if(next!==root){
      clear();
      sampler.reset();
      root=next;
    }
    if(!next)return;
    let pads;
    try{pads=navigator.getGamepads();}catch{return;}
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
