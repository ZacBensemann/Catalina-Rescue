import {MenuPad, menuButtonDown, menuDeviceRole, type MenuPadEvent} from '../input/MenuPad';
import {decodePovHat, identifyController, povHatAxisIndex} from '../input/ControllerDrivers';
import {menuTargets, moveMenuFocus, focusMenuTarget} from './MenuFocus';
import {MenuHints} from './MenuHints';
import {MenuEdit} from './MenuEdit';
import {MenuKeyboard} from './MenuKeyboard';

export function installMenuNavigation(){
  if(!navigator.getGamepads)return;
  const sampler=new MenuPad(), hints=new MenuHints(), edit=new MenuEdit(), keyboard=new MenuKeyboard();
  const lobby=document.getElementById('lobby-root')!;
  let root:HTMLElement|null=null, last:HTMLElement|null=null;
  let returnMode:HTMLElement|null=null;
  let device:number|undefined;
  const viewers=new Map([['hangar','btn-hangar'],['photo-mode','btn-photo']]);
  let opening:{dialog:string;kind:MenuPadEvent['kind']}|undefined;
  let identity="";
  const kitReady=new Map<number,{id:string; mapping:string}>();
  const orbitReady=new Map<number,string>();
  let orbitTime=0;
  // A pilot may still be looking around as the game pauses. Require
  // a centred right stick on entry, reconnect and focus recovery.
  function orbit(dialog:HTMLElement,pads:readonly (Gamepad|null)[],time:number){
    const dt=Math.min(.05,(time-orbitTime)/1000);
    orbitTime=time;
    for(const [index,id] of orbitReady)if(!pads[index]?.connected || pads[index]?.id!==id)orbitReady.delete(index);
    for(const pad of pads){
      if(!pad?.connected || pad.axes.length<4 || menuDeviceRole(pad)!=='pad')continue;
      const x=pad.axes[2],y=pad.axes[3],magnitude=Math.hypot(x,y);
      if(magnitude<=.18){
        orbitReady.set(pad.index,pad.id);
      }else if(orbitReady.get(pad.index)===pad.id){
        const scale=dt*(Math.min(1,magnitude)-.18)/(.82*magnitude);
        dialog.dispatchEvent(new CustomEvent('photo-orbit',{detail:{x:x*scale,y:y*scale}}));
        break;
      }
    }
  }
  // During a loss replay the pilot may still be holding the flight stick.
  // Read only a fresh D-pad or hat press, never a flight axis or trigger.
  function cycleKit(panel:HTMLElement,pads:readonly (Gamepad|null)[]){
    for(const index of kitReady.keys())if(!pads[index]?.connected)kitReady.delete(index);
    let action:string|undefined;
    let directions=false;
    for(const pad of pads){
      if(!pad?.connected)continue;
      const role=menuDeviceRole(pad);
      if(!role)continue;
      let x=0,y=0;
      if(role==='pad'){
        directions=true;
        x=Number(menuButtonDown(pad,15))-Number(menuButtonDown(pad,14));
        y=Number(menuButtonDown(pad,13))-Number(menuButtonDown(pad,12));
      }else{
        const hatAxis=povHatAxisIndex(pad,identifyController(pad));
        const raw=hatAxis!==undefined?pad.axes[hatAxis]:undefined;
        if(raw!==undefined)directions=true;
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
    if(panel.hasAttribute('data-directions')!==directions)panel.toggleAttribute('data-directions',directions);
    if(action)panel.querySelector<HTMLButtonElement>(`[data-kit="${action}"]`)?.click();
  }
  const shown=(el:HTMLElement|null)=>el && !el.hidden && !el.classList.contains('hidden');
  function current():HTMLElement|null{
    // A modal may be opened on top of another modal, including the remapper.
    // A docked room shares focus with the mode list behind any true modal.
    const selector='dialog[open]:not(#crew-link.room-docked)';
    const modal=document.activeElement?.closest(selector) ?? document.querySelector(selector);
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
    opening=undefined;
    returnMode=null;
    kitReady.clear();
    orbitReady.clear();
    if(rollback && edit.active?.isConnected)edit.handle('back');
    edit.reset();
    keyboard.reset();
    hints.hide();
    device=undefined;
    last=null;
  }
  function first(targets:HTMLElement[]){
    return targets.find(t=>t.hasAttribute('data-vote')) ??
      targets.find(t=>t.id==='hangar-next' || t.id==='photo-reset') ??
      targets.find(t=>t.matches('.resume-note')) ??
      targets.find(t=>t.matches('#list-solo [aria-pressed=true]')) ??
      targets.find(t=>t.matches('.mode-list [data-mode-choice]')) ??
      targets.find(t=>t.matches('[data-mode-group][aria-current=true]')) ?? targets[0];
  }
  function route(scope:HTMLElement,{action,kind,index}:MenuPadEvent){
    device=index;
    const wasEditing=!!edit.active || keyboard.active;
    // Keep vertical movement inside each independently scrolling column.
    const list=scope===lobby?scope.querySelector<HTMLElement>('.mode-list:not([hidden])'):null;
    const dock=scope===lobby?scope.querySelector<HTMLElement>('#crew-link.room-docked[open]'):null;
    const setup=list?.id==='list-solo'?scope.querySelector<HTMLElement>('#solo-setup'):null;
    const focused=document.activeElement;
    const inSetup=setup && setup.contains(focused);
    const inDock=dock && dock.contains(focused);
    const inList=list && list.contains(focused);
    let navigation=scope;
    if(inSetup)navigation=setup;
    else if(inDock)navigation=dock;
    else if(list && (!dock || inList))navigation=list;
    const choices=menuTargets(navigation);
    const selected=focused instanceof HTMLElement && choices.includes(focused)?focused:null;
    if(keyboard.active){
      if(action!=='start')keyboard.handle(action);
    }else if(edit.active){
      if(action!=='start')edit.handle(action);
    }else if(action==='back'){
      if(list){
        const trigger=scope.querySelector<HTMLButtonElement>('[data-mode-group][aria-expanded=true]');
        trigger?.click();
        if(trigger)focusMenuTarget(trigger);
      }else if(scope instanceof HTMLDialogElement){
        const cancel=scope.querySelector<HTMLButtonElement>('#hangar-close,#photo-close,.profile-editor:not([hidden]) #profile-cancel');
        if(cancel)cancel.click();else scope.close();
      }else choices.find(t=>t.matches('#btn-back,.resume-note,#arena-lobby,#btn-end-lobby'))?.click();
    }else if(action==='start'){
      if(scope===lobby && (!list || inSetup) && !dock){
        menuTargets(lobby).find(t=>t.matches('.resume-note,#btn-run,#btn-launch'))?.click();
      }
    }else if(action==='accept'){
      if(!selected){
        const target=first(choices);
        if(target)focusMenuTarget(target);
      }else if(!edit.begin(selected) && !(selected instanceof HTMLInputElement && keyboard.begin(selected,kind))){
        for(const [dialog,trigger] of viewers)if(selected.id===trigger)opening={dialog,kind};
        selected.click();
        if(selected.matches('[data-mode-group=multi][aria-expanded=true]')){
          const choice=lobby.querySelector<HTMLElement>('#list-multi [data-mode-choice]:enabled');
          if(choice)focusMenuTarget(choice);
        }
      }
    }else if(dock && inList && selected && action==='right'){
      const fields=menuTargets(dock);
      const target=fields.find(t=>t.matches('#link-name,#link-back'))??fields[0];
      if(target){
        returnMode=selected;
        focusMenuTarget(target);
      }
    }else if(list && inDock && selected && action==='left'){
      // Keep Left within a row of crew buttons. At its left edge, return
      // to the mode the pilot was browsing, even before selecting it.
      const previous=moveMenuFocus(dock,selected,'left');
      const here=selected.getBoundingClientRect(),there=previous?.getBoundingClientRect();
      if(previous && there && there.left<here.left && there.bottom>here.top && there.top<here.bottom){
        focusMenuTarget(previous);
      }else{
        const target=returnMode && list.contains(returnMode)?returnMode:first(menuTargets(list));
        if(target)focusMenuTarget(target);
      }
    }else if(setup && !inSetup && action==='right'){
      const fields=menuTargets(setup);
      const target=fields.find(t=>t.matches('select,input'))??fields[0];
      if(target)focusMenuTarget(target);
    }else if(list && inSetup && action==='left'){
      const target=first(menuTargets(list));
      if(target)focusMenuTarget(target);
    }else{
      const next=!selected ? first(choices) : moveMenuFocus(navigation,selected,action);
      if(next)focusMenuTarget(next);
    }
    const next=current();
    if(!next || next.id==='respawn-kit'){clear();return;}
    if(next!==scope || wasEditing!==(!!edit.active || keyboard.active))sampler.reset();
    if(next!==scope){
      root=next;
      edit.reset();
      orbitReady.clear();
      opening=undefined;
      const targets=menuTargets(next);
      const opener=viewers.get(scope.id);
      if(opener || viewers.has(next.id) || !targets.some(t=>t===document.activeElement)){
        const target=targets.find(t=>t.id===opener)??first(targets);
        if(target)focusMenuTarget(target);
      }
    }
    last=document.activeElement instanceof HTMLElement?document.activeElement:null;
    if(keyboard.active)hints.hide();else hints.show(next,kind,!!edit.active,index);
  }
  function frame(time:number){
    requestAnimationFrame(frame);
    if(document.hidden)return;
    const next=current();
    // Consume held controls during both dynamic imports. Start must not
    // launch or resume the flight behind a viewer as it opens.
    if(next===lobby && (document.getElementById('btn-hangar')?.ariaBusy==='true' ||
      document.getElementById('btn-photo')?.ariaBusy==='true')){
      sampler.reset();
      return;
    }
    const entry=opening && next?.id===opening.dialog?opening.kind:undefined;
    opening=undefined;
    if(next!==root){
      if(entry && next){
        // Pointer and keyboard users keep the stage's autofocus. A pilot
        // using a controller can immediately browse with a fresh trigger.
        const target=first(menuTargets(next));
        if(target)focusMenuTarget(target);
        last=target??null;
        hints.show(next,entry,false,device);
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
    if(next.id==='photo-mode')orbit(next,pads,time);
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
