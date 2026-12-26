import type {HudSnapshot} from '../types';
import './rescue-display.css';

type Direction=-1|0|1;
const write=(node:HTMLElement,text:string)=>{if(node.textContent!==text)node.textContent=text;};

/** Server snapshots drive the beacon, boarding meter and rescue credit. */
export class RescueDisplay {
  private readonly root=document.createElement('section');
  private readonly title:HTMLElement;
  private readonly detail:HTMLElement;
  private readonly signal:HTMLButtonElement;
  private readonly left:HTMLButtonElement;
  private readonly right:HTMLButtonElement;
  private readonly meter:HTMLProgressElement;
  private pointer?:number;
  private keyboard?:HTMLButtonElement;
  private round?:string|number;
  private count=0;
  private thanksUntil=0;

  constructor(parent:HTMLElement,toggleSignal:()=>void,private steer:(turn:Direction)=>void){
    const root=this.root;
    root.id='rescue-display';
    root.hidden=true;
    root.setAttribute('aria-label','Air-sea rescue');
    root.innerHTML=`
      <button type="button" id="rescue-left" aria-label="Steer parachute left">‹</button>
      <div class="rescue-readout">
        <strong></strong><span></span>
        <progress max="1" aria-label="Boarding progress" hidden></progress>
      </div>
      <button type="button" id="rescue-signal" aria-pressed="false">Signal SOS</button>
      <button type="button" id="rescue-right" aria-label="Steer parachute right">›</button>`;
    this.title=root.querySelector('strong')!;
    this.detail=root.querySelector('span')!;
    this.meter=root.querySelector('progress')!;
    this.signal=root.querySelector('#rescue-signal')!;
    this.left=root.querySelector('#rescue-left')!;
    this.right=root.querySelector('#rescue-right')!;
    this.signal.onclick=()=>{if(!root.hidden&&!this.signal.hidden)toggleSignal();};
    root.onmousedown=e=>e.stopPropagation();
    root.onpointerdown=e=>e.stopPropagation();
    root.onkeydown=e=>{
      if(e.key==='Enter'||e.code==='Space'){
        e.stopPropagation();
        if(e.repeat)e.preventDefault();
      }
    };
    this.bind(this.left,-1);
    this.bind(this.right,1);
    window.addEventListener('blur',this.release);
    parent.append(root);
  }

  private bind(button:HTMLButtonElement,turn:Direction){
    button.onpointerdown=e=>{
      if(e.button!==0||this.pointer!==undefined||this.keyboard)return;
      button.setPointerCapture(e.pointerId);
      this.pointer=e.pointerId;
      this.steer(turn);
    };
    button.onlostpointercapture=button.onpointerup=button.onpointercancel=e=>{
      if(e.pointerId===this.pointer)this.release();
    };
    button.onkeydown=e=>{
      if(e.code!=='Space'&&e.key!=='Enter')return;
      e.preventDefault();
      if(!e.repeat&&this.pointer===undefined&&!this.keyboard){
        this.keyboard=button;
        this.steer(turn);
      }
    };
    button.onkeyup=e=>{if(e.code==='Space'||e.key==='Enter')this.release();};
    button.onblur=()=>{if(this.keyboard===button)this.release();};
  }

  private release=()=>{
    if(this.pointer===undefined&&!this.keyboard)return;
    this.pointer=this.keyboard=undefined;
    this.steer(0);
  };

  private show(down:boolean,title:string,detail:string,progress=0,turn=false,signal=false){
    const role=down?'down':'pilot';
    if(this.root.dataset.role!==role)this.root.dataset.role=role;
    if(this.root.hidden)this.root.hidden=false;
    if(!turn)this.release();
    if(this.left.hidden===turn)this.left.hidden=this.right.hidden=!turn;
    if(this.signal.hidden===signal)this.signal.hidden=!signal;
    write(this.title,title);
    write(this.detail,detail);
    const active=progress>0;
    if(this.meter.hidden===active)this.meter.hidden=!active;
    if(active&&this.meter.value!==progress)this.meter.value=progress;
  }

  private hide(){
    this.release();
    if(!this.root.hidden)this.root.hidden=true;
  }

  update(snap?:HudSnapshot){
    const a=snap?.arena;
    if(!a||!snap||a.winner||snap.missionState!=='playing'){
      this.round=undefined;
      return this.hide();
    }
    if(this.round!==a.id){
      this.round=a.id;
      this.count=a.rescues;
      this.thanksUntil=0;
    }
    if(a.signal==='lost'||a.respawnPending)return this.hide();
    if(a.waitingForRespawn){
      const r=a.rescue;
      if(!r||r.onLand)return this.hide();
      const pilot=(id:string)=>a.ranks.find(p=>p.id===id)?.name??'a Catalina';
      if(r.savedBy)return this.show(true,'Rescued by '+pilot(r.savedBy),a.manualRespawn?'Respawn when ready':'Returning to flight');
      const turn=!a.sunk&&r.y>1;
      const sending=r.signal>0;
      const canSignal=a.canSignal&&!a.local&&a.ranks.some(p=>!p.mine&&!p.skill&&(!a.teams||p.team===a.team));
      if(!turn&&!sending&&!canSignal)return this.hide();
      const shortcut=a.bailKey&&a.bailKey!=='Unbound'?a.bailKey:'';
      if(this.signal.dataset.key!==shortcut)this.signal.dataset.key=shortcut;
      write(this.signal,sending?'Stop SOS':'Signal SOS');
      if(this.signal.getAttribute('aria-pressed')!==String(sending))
        this.signal.setAttribute('aria-pressed',String(sending));
      const title=r.by?'Boarding · '+pilot(r.by):turn?'Parachute · '+Math.ceil(r.y)+' m':
        a.sunk?'Life raft · Hull sunk':'In the water';
      const timer='SOS '+Math.ceil(r.signal)+'s';
      const detail=r.progress>0?'Pickup · '+Math.floor(r.progress*100)+'%':
        turn?'Roll to steer'+(sending?' · '+timer:canSignal?' · SOS off':''):
        sending?timer+(a.manualRespawn?' · Await Catalina':' · Respawn held'):
        a.manualRespawn?'Call a Catalina or respawn':'SOS delays respawn';
      return this.show(true,title,detail,r.progress,turn,canSignal||sending);
    }
    if(a.rescues>this.count)this.thanksUntil=performance.now()+3800;
    this.count=a.rescues;
    if(this.thanksUntil>performance.now())return this.show(false,'Pilot aboard','Rescues this round · '+a.rescues);
    if(a.model&&a.model!=='catalina')return this.hide();
    let target:typeof a.survivors[number]|undefined;
    let distance=Infinity;
    for(const r of a.survivors){
      if(r.id===a.playerId||r.savedBy||!r.signal)continue;
      const d=Math.hypot(r.x-snap.shipX,r.z-snap.shipZ);
      if(d<distance||r.by===a.playerId){target=r;distance=d;}
      if(r.by===a.playerId)break;
    }
    if(!target)return this.hide();
    const bearing=(Math.atan2(target.x-snap.shipX,snap.shipZ-target.z)*180/Math.PI+360)%360;
    const delta=(bearing-snap.headingDeg+540)%360-180;
    const range=distance<1000?Math.round(distance)+' m':(distance/1000).toFixed(1)+' km';
    const heading=String(Math.round(bearing)%360).padStart(3,'0')+'°';
    const course=(Math.abs(delta)<6?'↑':delta<0?'←':'→')+' '+heading+' · '+range;
    const hint=target.by&&target.by!==a.playerId?'Pickup underway':
      target.progress>0?'Hold · '+Math.floor(target.progress*100)+'%':
      target.y>1?'Chute · '+Math.ceil(target.y)+' m':
      !snap.isOnWater?'Land within 60 m':
      distance>60?'Taxi within 60 m':
      (snap.groundSpeedMs??snap.speedKnots/1.94384)>12?'Slow to 23 kt over water':'Hold 3 s · ≤23 kt';
    this.show(false,'SOS · '+target.name,course+' · '+hint,target.progress);
  }

  dispose(){
    this.release();
    window.removeEventListener('blur',this.release);
    this.root.remove();
  }
}
