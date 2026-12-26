import type {HudSnapshot} from '../types';
import './alpine-display.css';

function text(node:HTMLElement,content:string){
  if(node.textContent!==content)node.textContent=content;
}

export class AlpineDisplay {
  private panel=document.createElement('section');
  private cue=document.createElement('div');
  private objective=document.createElement('strong');
  private clock=document.createElement('time');
  private leg=document.createElement('span');
  private detail=document.createElement('div');
  private hold=document.createElement('progress');
  private assist=document.createElement('button');

  constructor(root:HTMLElement,toggle?:()=>void){
    this.panel.className='alpine-rescue';
    this.panel.setAttribute('aria-label','Mountain rescue');
    this.panel.hidden=this.cue.hidden=true;
    this.cue.className='alpine-beacon';
    this.cue.setAttribute('aria-hidden','true');
    this.hold.max=1;
    this.hold.setAttribute('aria-label','Team progress at target');
    this.assist.type='button';
    this.assist.id='alpine-assist';
    this.assist.title='Guide the descent and taxi to the raft. Steer to adjust course.';
    this.assist.onclick=()=>toggle?.();
    this.panel.append(this.leg,this.clock,this.objective,this.detail,this.hold,this.assist);
    root.append(this.panel,this.cue);
  }

  update(s:HudSnapshot,shortcut:string){
    const r=s.alpineRescue,p=this.panel;
    if(!r || s.missionState!=='playing'){
      if(!p.hidden)p.hidden=true;
      if(!this.cue.hidden)this.cue.hidden=true;
      if(r && p.dataset.phase!==r.phase)p.dataset.phase=r.phase;
      return;
    }
    if(p.hidden)p.hidden=false;
    if(p.dataset.phase!==r.phase)p.dataset.phase=r.phase;
    const search=r.phase==='search';
    const seconds=Math.ceil(r.seconds);
    text(this.clock,Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'));
    text(this.leg,search?'01  /  SEARCH':r.practice?'PRACTICE': '02  /  RECOVERY');
    p.classList.toggle('urgent',seconds<=60);
    text(this.objective,r.objective);
    const distance=r.distance>=1000?(r.distance/1000).toFixed(1)+' km':Math.round(r.distance)+' m';
    const track=String(Math.round(r.bearing)%360).padStart(3,'0')+'°';
    const height=search?Math.round(r.height)+' m above site':s.isOnWater?Math.round((s.groundSpeedMs??0)*1.94384)+' kt':Math.round(r.height)+' m above lake';
    text(this.detail,track+' · '+distance+' · '+height);
    if(this.hold.hidden!==!r.progress)this.hold.hidden=!r.progress;
    if(r.progress)this.hold.value=r.progress;
    if(this.assist.hidden!==search)this.assist.hidden=search;
    if(!search){
      const on=!!s.approachAssist;
      if(this.assist.getAttribute('aria-pressed')!==String(on))this.assist.setAttribute('aria-pressed',String(on));
      text(this.assist,(on?'Assist on':s.isOnWater?'Taxi assist':'Approach assist')+(document.documentElement.classList.contains('touch-flight')?'':shortcut));
    }
    const {x,y,inFront}=r.screen;
    const hidden=s.peekBehind || !inFront || x<.06 || x>.94 || y<.11 || y>.85 || r.distance<85;
    if(this.cue.hidden!==!!hidden)this.cue.hidden=!!hidden;
    if(!hidden){
      this.cue.classList.toggle('raised',s.cameraMode==='chase' && Math.abs(x-.5)<.24 && y>.41 && y<.7);
      this.cue.style.left=x*100+'%';
      this.cue.style.top=y*100+'%';
      text(this.cue,search?'RIDGE':r.viaFinal?'FINAL':'RAFT');
    }
  }
}
