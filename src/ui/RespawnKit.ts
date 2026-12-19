import {arenaWeapon, arenaWeapons, type ArenaModelId, type ArenaWeaponId} from '../../server/weapons.mjs';
import {CONTROL_BINDINGS_EVENT, loadControlBindings} from '../input/ControlBindings';
import './respawn-kit.css';

const aircraft:Record<ArenaModelId,string>={catalina:'Catalina',corsair:'Corsair',mustang:'Mustang',spitfire:'Spitfire',zero:'Zero'};
export type RespawnModel=ArenaModelId;
const models=Object.keys(aircraft) as RespawnModel[];
const weapons=Object.keys(arenaWeapons) as ArenaWeaponId[];

export function arenaKitLabel(model?:RespawnModel,weapon?:ArenaWeaponId):string {
  return (aircraft[model??'catalina']??aircraft.catalina)+' · '+arenaWeapon(weapon).label;
}

function step<T>(items:T[],current:T,delta:number):T {
  return items[(items.indexOf(current)+delta+items.length)%items.length];
}

function picker(id:'model'|'weapon',label:string,key:string){
  return `<div class="kit-picker" role="group" aria-label="${label}">
    <button type="button" data-kit="${id}-prev" aria-label="Previous ${label}">‹</button>
    <div><small>${label} <kbd>${key}</kbd></small>
      <output id="respawn-${id}" aria-label="Next ${label}"></output></div>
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

  constructor(host:HTMLElement,private choose:(model:RespawnModel,weapon:ArenaWeaponId)=>void){
    const panel=this.panel;
    panel.id='respawn-kit';
    panel.hidden=true;
    panel.setAttribute('aria-label','Next respawn loadout');
    panel.innerHTML=`<header>Next loadout <span role="timer"></span></header>
      ${picker('model','aircraft','7')}${picker('weapon','weapon','8')}`;
    this.timer=panel.querySelector('[role=timer]')!;
    this.modelLabel=panel.querySelector('#respawn-model')!;
    this.weaponLabel=panel.querySelector('#respawn-weapon')!;
    panel.addEventListener('mousedown',event=>event.stopPropagation());
    panel.addEventListener('pointerdown',event=>event.stopPropagation());
    panel.addEventListener('keydown',event=>{
      if(event.code==='Space' || event.code==='Enter')event.stopPropagation();
    });
    panel.addEventListener('click',event=>{
      if(event.target instanceof HTMLButtonElement && !panel.hidden){
        const action=event.target.dataset.kit!;
        this.cycle(action.startsWith('model'),action.endsWith('next')?1:-1);
      }
    });
    host.append(panel);
  }

  private bindings=()=>{
    this.remapped=Object.values(loadControlBindings().keys);
    for(const key of this.panel.querySelectorAll('kbd')){
      const digit=key.textContent!;
      const button=key.closest('.kit-picker')!.querySelector('button:last-child')!;
      key.hidden=this.remapped.includes('Digit'+digit);
      if(key.hidden)button.removeAttribute('aria-keyshortcuts');
      else button.setAttribute('aria-keyshortcuts',digit);
    }
  };

  private keydown=(event:KeyboardEvent)=>{
    if((event.code!=='Digit7' && event.code!=='Digit8') || this.remapped.includes(event.code) ||
       event.defaultPrevented || event.isComposing || event.altKey || event.metaKey || event.ctrlKey ||
       !this.panel.getClientRects().length || document.querySelector('dialog[open]') ||
       (event.target instanceof HTMLElement && event.target.closest('input,select,textarea,[contenteditable]')))return;
    event.preventDefault();
    event.stopPropagation();
    if(!event.repeat)this.cycle(event.code==='Digit7',event.shiftKey?-1:1);
  };

  private cycle(model:boolean,delta:number){
    const nextModel=model?step(models,this.model,delta):this.model;
    const nextWeapon=model?this.weapon:step(weapons,this.weapon,delta);
    this.update(true,nextModel,nextWeapon,this.seconds);
    this.choose(nextModel,nextWeapon);
  }

  update(visible:boolean,model:RespawnModel,weapon:ArenaWeaponId,seconds:number){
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
      }
      return;
    }
    if(opening || model!==this.model)this.modelLabel.textContent=aircraft[model];
    if(opening || weapon!==this.weapon)this.weaponLabel.textContent=arenaWeapons[weapon].label;
    if(opening || seconds!==this.seconds)this.timer.textContent=seconds>0?'Respawn in '+Math.ceil(seconds)+'s':'';
    this.model=model;
    this.weapon=weapon;
    this.seconds=seconds;
  }
}
