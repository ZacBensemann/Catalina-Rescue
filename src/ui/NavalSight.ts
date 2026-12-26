import type {HudSnapshot} from '../types';
import type {TorpedoCue} from '../game/TorpedoLead';
import './naval-sight.css';

const write=(el:HTMLElement,value:string)=>{if(el.textContent!==value)el.textContent=value;};
const pct=(n:number)=>(n*100).toFixed(3)+'%';
const within=(v:number)=>v>=0&&v<=1;
function place(el:HTMLElement,x:number,y:number){
  const visible=within(x)&&within(y);
  if(el.hidden===visible)el.hidden=!visible;
  if(visible){
    el.style.left=pct(x);
    el.style.top=pct(y);
  }
  return visible;
}

/** The diamond follows the predicted ship position. The open circle follows
 * the torpedo course at the same range. Neither mark steers the weapon. */
export class NavalSight {
  private root=document.createElement('section');
  private selector:HTMLButtonElement;
  private shortcut:HTMLElement;
  private advice:HTMLElement;
  private detail:HTMLElement;
  private guidance:HTMLElement;
  private vector:SVGLineElement;
  private target:HTMLElement;
  private aim:HTMLElement;
  private marks:HTMLElement;

  constructor(parent:HTMLElement,toggle:()=>void){
    const root=this.root;
    root.id='naval-sight';
    root.hidden=true;
    root.setAttribute('aria-label','Naval ordnance');
    root.innerHTML=`
      <div class="torpedo-marks" aria-hidden="true" hidden>
        <svg width="100%" height="100%"><line/></svg>
        <i id="torpedo-lead" hidden></i><i id="torpedo-aim" hidden></i>
      </div>
      <div class="naval-rack">
        <button id="naval-switch" type="button" aria-label="Use torpedo instead of bombs" aria-pressed="false">
          <span>Bombs</span> ⇄ <span>Torpedo</span><kbd></kbd>
        </button>
        <div id="torpedo-guidance" hidden><strong role="status"></strong><span></span></div>
      </div>`;
    this.selector=root.querySelector('#naval-switch')!;
    this.shortcut=root.querySelector('kbd')!;
    this.guidance=root.querySelector('#torpedo-guidance')!;
    this.advice=root.querySelector('strong')!;
    this.detail=this.guidance.querySelector('span')!;
    this.marks=root.querySelector('.torpedo-marks')!;
    this.vector=root.querySelector('line')!;
    this.target=root.querySelector('#torpedo-lead')!;
    this.aim=root.querySelector('#torpedo-aim')!;
    this.selector.onpointerdown=e=>e.stopPropagation();
    this.selector.onmousedown=e=>e.stopPropagation();
    this.selector.onkeydown=e=>{
      if(e.code==='Enter'||e.code==='Space'){
        e.stopPropagation();
        if(e.repeat)e.preventDefault();
      }
    };
    this.selector.onclick=()=>{if(!this.root.hidden)toggle();};
    parent.append(root);
  }

  private draw(lead:TorpedoCue['lead']){
    if(!lead){
      if(!this.marks.hidden)this.marks.hidden=true;
      return false;
    }
    if(this.marks.hidden)this.marks.hidden=false;
    const visible=place(this.target,lead.x,lead.y);
    const aimed=place(this.aim,lead.aimX,lead.aimY);
    const show=visible&&within(lead.fromX)&&within(lead.fromY);
    this.vector.style.display=show?'':'none';
    if(show){
      this.vector.setAttribute('x1',pct(lead.fromX));
      this.vector.setAttribute('y1',pct(lead.fromY));
      this.vector.setAttribute('x2',pct(lead.x));
      this.vector.setAttribute('y2',pct(lead.y));
    }
    return visible&&aimed;
  }

  update(snap?:HudSnapshot){
    const cue=snap?.torpedo;
    if(!cue||!snap||snap.missionState!=='playing'){
      if(!this.root.hidden)this.root.hidden=true;
      return;
    }
    if(this.root.hidden)this.root.hidden=false;
    const selected=!!snap.torpedoSelected;
    if(this.selector.getAttribute('aria-pressed')!==String(selected))
      this.selector.setAttribute('aria-pressed',String(selected));
    const key=snap.ordnanceKey;
    write(this.shortcut,key&&key!=='Unbound'?key:'');
    const lead=selected&&!snap.peekBehind?cue.lead:undefined;
    const visible=this.draw(lead);
    const cooldown=Math.max(0,Math.ceil(snap.ordnanceCooldown??0));
    const note=snap.ordnanceNote;
    const ready=!!lead?.aligned&&!cue.warning&&!cooldown&&!note&&visible;
    this.root.classList.toggle('torpedo-ready',ready);
    if(this.guidance.hidden===selected)this.guidance.hidden=!selected;
    if(!selected)return;
    const drop=snap.dropKey;
    const hint=drop&&drop!=='Unbound'?' · '+drop:'';
    const instruction=note||(cooldown?'Reload · '+cooldown+' s':
      cue.warning|| (ready?'Release'+hint:
      !lead?'Manual aim':visible?'Align ○ with ◇':'Bring ship into view'));
    const telemetry=visible&&lead?
      lead.seconds.toFixed(1)+' s run · '+Math.round(lead.miss)+' m miss':
      '8–85 m · 59–213 kt';
    write(this.advice,instruction);
    write(this.detail,telemetry);
  }

  dispose(){this.root.remove();}
}
