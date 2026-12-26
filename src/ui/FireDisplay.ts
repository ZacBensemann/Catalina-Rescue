import {Vector3,type Camera} from 'three';
import {CONTROL_BINDINGS_EVENT,formatKeyCode,getEffectiveKey,loadControlBindings} from '../input/ControlBindings';
import type {FireHud} from '../game/FireMission';
import './fire-display.css';

function label(node:HTMLElement,text:string){
  if(node.textContent!==text)node.textContent=text;
}
const drift=['N','NE','E','SE','S','SW','W','NW'];

/** The ring is where water released now will land, including wind, the
 * aircraft's climb rate and intervening slopes. The diamond marks the fire. */
export class FireDisplay {
  private readonly panel=document.createElement('section');
  private readonly ring=document.createElement('div');
  private readonly marker=document.createElement('div');
  private readonly tank:HTMLElement;
  private readonly wind:HTMLElement;
  private readonly order:HTMLElement;
  private readonly count:HTMLElement;
  private readonly point=new Vector3();
  private key='';
  private readonly bindings=()=>{
    const code=getEffectiveKey(loadControlBindings(),'fire');
    this.key=code?formatKeyCode(code):'Trigger';
  };

  constructor(parent:HTMLElement){
    this.panel.id='fire-tank';
    this.panel.setAttribute('aria-label','Water bomber');
    this.panel.innerHTML=`<header><span id="fire-litres"></span>
      <span id="fire-count"></span><span id="fire-wind"></span></header>
      <div class="tank-gauge"><i></i></div><div id="fire-cue"></div>`;
    this.tank=this.panel.querySelector('#fire-litres')!;
    this.count=this.panel.querySelector('#fire-count')!;
    this.wind=this.panel.querySelector('#fire-wind')!;
    this.order=this.panel.querySelector('#fire-cue')!;
    this.ring.id='fire-sight';
    this.marker.id='fire-diamond';
    this.ring.setAttribute('aria-hidden','true');
    this.marker.setAttribute('aria-hidden','true');
    this.panel.hidden=this.ring.hidden=this.marker.hidden=true;
    parent.append(this.panel,this.marker,this.ring);
  }

  private place(node:HTMLElement,camera:Camera,p:FireHud['aim'],above:number){
    const v=this.point.set(p.x,p.y+above,p.z).project(camera);
    node.hidden=v.z>1 || v.z< -1 || Math.abs(v.x)>.96 || v.y<-.94 || v.y>.78;
    if(!node.hidden){
      node.style.left=((v.x+1)*50).toFixed(2)+'%';
      node.style.top=((1-v.y)*50).toFixed(2)+'%';
    }
  }

  update(h:FireHud|undefined,camera:Camera){
    if(!h){
      if(!this.panel.hidden){
        this.panel.hidden=this.ring.hidden=this.marker.hidden=true;
        window.removeEventListener(CONTROL_BINDINGS_EVENT,this.bindings);
      }
      return;
    }
    if(this.panel.hidden){
      this.panel.hidden=false;
      this.bindings();
      window.addEventListener(CONTROL_BINDINGS_EVENT,this.bindings);
    }
    const litres=Math.floor(h.litres);
    label(this.tank,litres+' L');
    label(this.count,h.burning+(h.burning===1?' fire':' fires'));
    const knots=Math.round(1.94384*Math.hypot(h.windX,h.windZ));
    const bearing=Math.round(4*Math.atan2(h.windX,-h.windZ)/Math.PI);
    label(this.wind,knots?knots+' kt → '+drift[(bearing+8)%8]:'Calm');
    this.panel.style.setProperty('--tank',String(litres/h.capacity));
    this.panel.classList.toggle('release',h.onTarget);
    this.panel.classList.toggle('danger',h.integrity<.4);
    const touch=document.documentElement.classList.contains('touch-flight');
    const button=touch?'Drop':this.key;
    const cue=h.onTarget ? (touch?'Tap Drop now':'Drop now · '+button)
      :h.scooping?'Filling · Hold level over water'
      :h.notice || h.warning || (h.litres<400?'Skim sea below 9 m · 20–110 kt'
        :h.litres<h.capacity && !h.ready?'Keep skimming or climb away'
        :touch?'Ring on diamond · Tap Drop':'Ring on diamond · '+button);
    label(this.order,cue);
    this.place(this.marker,camera,h,6);
    if(h.ready)this.place(this.ring,camera,h.aim,2);
    else this.ring.hidden=true;
    this.ring.classList.toggle('release',h.onTarget);
  }
}
