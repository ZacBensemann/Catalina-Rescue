import {arenaWeapon, arenaWeapons, type ArenaModelId, type ArenaWeaponId} from '../../server/weapons.mjs';
import {CONTROL_BINDINGS_EVENT, loadControlBindings} from '../input/ControlBindings';
import {menuButtonDown,menuDeviceRole} from '../input/MenuPad';
import {pads as availablePads} from '../input/Devices';
import './respawn-kit.css';

const aircraft:Record<ArenaModelId,string>={catalina:'Catalina',corsair:'Corsair',mustang:'Mustang',spitfire:'Spitfire',zero:'Zero'};
export type RespawnModel=ArenaModelId;
const models=Object.keys(aircraft) as RespawnModel[];
const weapons=Object.keys(arenaWeapons) as ArenaWeaponId[];
const roles:Record<ArenaModelId,string>={
  catalina:'Flying boat',corsair:'High speed',mustang:'Pursuit',spitfire:'Agile',zero:'Tight turns',
};
const gunRoles:Record<ArenaWeaponId,string>={fifty_cal:'Rapid fire',autocannon:'Cannon',heavy:'High damage'};

export function arenaKitLabel(model?:RespawnModel,weapon?:ArenaWeaponId):string {
  return (aircraft[model??'catalina']??aircraft.catalina)+' · '+arenaWeapon(weapon).label;
}

function step<T>(items:T[],current:T,delta:number):T {
  return items[(items.indexOf(current)+delta+items.length)%items.length];
}

function picker(id:'model'|'weapon',label:string,key:string){
  return `<div class="kit-picker" role="group" aria-label="${label}">
    <button type="button" data-kit="${id}-prev" aria-label="Previous ${label}">‹</button>
    <div><small>${label} <kbd>${key}</kbd><span class="kit-direction" aria-hidden="true">${id==='model'?'← →':'↑ ↓'}</span></small>
      <output id="respawn-${id}" aria-label="Next ${label}"></output><span class="kit-role"></span></div>
    <button type="button" data-kit="${id}-next" aria-label="Next ${label}">›</button>
  </div>`;
}

export class RespawnKit {
  private readonly panel=document.createElement('section');
  private readonly modelLabel:HTMLElement;
  private readonly weaponLabel:HTMLElement;
  private readonly timer:HTMLElement;
  private model:RespawnModel='catalina';
  private weapon:ArenaWeaponId='fifty_cal';
  private seconds=-1;
  private remapped:string[]=[];
  private pending=false;
  private signalLost=false;
  private manual=false;
  private readonly launch:HTMLButtonElement;
  private readonly launchText:HTMLElement;
  private readonly shortcut:HTMLElement;
  private padReady=new Map<number,{id:string,mapping:string,armed:boolean}>();

  constructor(host:HTMLElement,private choose:(model:RespawnModel,weapon:ArenaWeaponId)=>void,
    private spawn?:(model:RespawnModel,weapon:ArenaWeaponId)=>void){
    const panel=this.panel;
    panel.id='respawn-kit';
    panel.hidden=true;
    panel.setAttribute('aria-label','Next respawn loadout');
    panel.classList.toggle('manual',!!spawn);
    panel.innerHTML=`<header>Next loadout <span role="timer"></span></header>
      ${picker('model','aircraft','7')}${picker('weapon','weapon','8')}
      <button type="button" id="kit-respawn" hidden disabled><span aria-live="polite"></span><kbd></kbd></button>`;
    this.launch=panel.querySelector('#kit-respawn')!;
    this.launch.hidden=!spawn;
    this.launchText=this.launch.querySelector('span')!;
    this.shortcut=this.launch.querySelector('kbd')!;
    this.timer=panel.querySelector('[role=timer]')!;
    this.modelLabel=panel.querySelector('#respawn-model')!;
    this.weaponLabel=panel.querySelector('#respawn-weapon')!;
    panel.addEventListener('mousedown',event=>event.stopPropagation());
    panel.addEventListener('pointerdown',event=>event.stopPropagation());
    panel.addEventListener('keydown',event=>{
      if(event.code==='Space' || event.code==='Enter')event.stopPropagation();
    });
    panel.addEventListener('click',event=>{
      if(event.target instanceof Element && !panel.hidden){
        const button=event.target.closest('button');
        if(button===this.launch){this.confirm();return;}
        const action=button?.dataset.kit;
        if(!action || this.pending)return;
        this.cycle(action.startsWith('model'),action.endsWith('next')?1:-1);
      }
    });
    host.append(panel);
  }

  private bindings=()=>{
    this.remapped=Object.values(loadControlBindings().keys);
    for(const key of this.panel.querySelectorAll<HTMLElement>('.kit-picker kbd')){
      const digit=key.textContent!;
      const button=key.closest('.kit-picker')!.querySelector('button:last-child')!;
      key.hidden=this.remapped.includes('Digit'+digit);
      if(key.hidden)button.removeAttribute('aria-keyshortcuts');
      else button.setAttribute('aria-keyshortcuts',digit);
    }
    if(this.remapped.includes('Enter'))this.launch.removeAttribute('aria-keyshortcuts');
    else this.launch.setAttribute('aria-keyshortcuts','Enter');
  };

  private keydown=(event:KeyboardEvent)=>{
    const confirm=this.manual && (event.code==='Enter' || event.code==='NumpadEnter');
    // The kit listens in capture, before a focused SOS or canopy button
    // can consume Enter. Let that button handle its own activation.
    if(confirm && event.target instanceof HTMLElement && event.target.closest('#rescue-display button'))return;
    if((!confirm && event.code!=='Digit7' && event.code!=='Digit8') || this.remapped.includes(event.code) ||
       event.defaultPrevented || event.isComposing || event.altKey || event.metaKey || event.ctrlKey ||
       !this.panel.getClientRects().length || document.querySelector('dialog[open]') ||
       (event.target instanceof HTMLElement && event.target.closest('input,select,textarea,[contenteditable]')))return;
    event.preventDefault();
    event.stopPropagation();
    if(event.repeat || this.pending)return;
    if(confirm)this.confirm();
    else this.cycle(event.code==='Digit7',event.shiftKey?-1:1);
  };

  private confirm(){
    if(!this.spawn || this.panel.hidden || this.launch.disabled)return;
    this.update(true,this.model,this.weapon,0,true,true);
    this.spawn(this.model,this.weapon);
  }

  // MenuNavigation owns the D-pad and POV. A held flight button must be
  // released after the cooldown, including on a newly connected controller.
  private pollConfirm(){
    const pads=availablePads();
    for(const index of this.padReady.keys())if(!pads[index]?.connected)this.padReady.delete(index);
    let key=this.remapped.includes('Enter')?'':'Enter';
    for(const pad of pads){
      if(!pad?.connected)continue;
      const role=menuDeviceRole(pad);
      if(!role)continue;
      key=role==='pad'?'A / ×':'Btn 0';
      let gate=this.padReady.get(pad.index);
      if(!gate || gate.id!==pad.id || gate.mapping!==pad.mapping){
        gate={id:pad.id,mapping:pad.mapping,armed:false};
        this.padReady.set(pad.index,gate);
      }
      const down=menuButtonDown(pad,0);
      if(down && gate.armed && !document.querySelector('dialog[open]') && !document.hidden){
        gate.armed=false;
        this.confirm();
        return;
      }
      gate.armed=!down;
    }
    if(this.shortcut.textContent!==key)this.shortcut.textContent=key;
  }

  private cycle(model:boolean,delta:number){
    const nextModel=model?step(models,this.model,delta):this.model;
    const nextWeapon=model?this.weapon:step(weapons,this.weapon,delta);
    this.update(true,nextModel,nextWeapon,this.seconds,false,this.manual,this.signalLost);
    this.choose(nextModel,nextWeapon);
  }

  update(visible:boolean,model:RespawnModel,weapon:ArenaWeaponId,seconds:number,pending=false,manual=!!this.spawn,signalLost=false){
    const opening=visible && this.panel.hidden;
    if(opening){
      this.bindings();
      window.addEventListener(CONTROL_BINDINGS_EVENT,this.bindings);
      window.addEventListener('keydown',this.keydown,true);
      this.panel.hidden=false;
    }else if(!visible){
      if(!this.panel.hidden){
        window.removeEventListener(CONTROL_BINDINGS_EVENT,this.bindings);
        window.removeEventListener('keydown',this.keydown,true);
        this.panel.hidden=true;
        this.padReady.clear();
      }
      return;
    }
    if(opening || model!==this.model){
      this.modelLabel.textContent=aircraft[model];
      this.modelLabel.nextElementSibling!.textContent=roles[model];
    }
    if(opening || weapon!==this.weapon){
      this.weaponLabel.textContent=arenaWeapons[weapon].label;
      this.weaponLabel.nextElementSibling!.textContent=gunRoles[weapon];
    }
    manual=manual && !!this.spawn;
    pending=manual && pending;
    if(opening || this.manual!==manual || pending!==this.pending || signalLost!==this.signalLost ||
       Math.ceil(seconds)!==Math.ceil(this.seconds)){
      this.manual=manual;
      this.signalLost=signalLost;
      this.panel.classList.toggle('manual',manual);
      this.launch.hidden=!manual;
      this.launch.disabled=!manual || pending || signalLost || seconds>0;
      if(this.launch.disabled)this.padReady.clear();
      for(const button of this.panel.querySelectorAll<HTMLButtonElement>('[data-kit]'))button.disabled=pending;
      if(manual){
        this.timer.textContent=pending || signalLost?'':seconds>0?'Choose your kit':'Ready when you are';
        this.launchText.textContent=signalLost?'Waiting for connection':
          pending?'Joining flight…':seconds>0?'Ready in '+Math.ceil(seconds)+'s':'Respawn';
        this.shortcut.hidden=this.launch.disabled;
      }else this.timer.textContent=seconds>0?'Respawn in '+Math.ceil(seconds)+'s':'';
    }
    this.model=model;
    this.weapon=weapon;
    this.seconds=seconds;
    this.pending=pending;
    if(!this.launch.disabled)this.pollConfirm();
  }
}
