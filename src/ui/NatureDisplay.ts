import type {HudSnapshot} from '../types';
import {natureNames} from '../game/FlightLabels';

const set=(el:HTMLElement,text:string)=>{if(el.textContent!==text)el.textContent=text;};

export class NatureDisplay {
  readonly panel=document.createElement('section');
  private alternate=document.createElement('div');
  private ice=document.createElement('div');
  private lines:HTMLElement[];
  constructor(private root:HTMLElement){
    this.panel.id='nature-hud';
    this.ice.id='nature-ice';
    this.panel.hidden=this.ice.hidden=true;
    this.panel.innerHTML='<header><strong></strong><time></time></header><div></div><p></p><footer></footer><i></i>';
    this.lines=Array.from(this.panel.querySelectorAll('strong,time,div,p,footer,i'));
    this.panel.append(this.alternate);
    this.root.append(this.panel,this.ice);
  }
  update(s:HudSnapshot){
    const f=s.wildfire,h=s.natureFlight,t=f??h,active=s.missionState==='playing';
    this.root.classList.toggle('nature-flight',!!s.nature);
    this.panel.hidden=!active || !t;
    this.ice.hidden=!active || !(s.icing && s.icing>.02);
    if(!this.ice.hidden)set(this.ice,'Ice '+Math.round(100*s.icing!)+'% · Leave cloud to restore power');
    if(!active || !s.nature || !t)return;
    const seconds=Math.max(0,Math.ceil(t.seconds));
    const [name,clock,order,detail,course,bar]=this.lines;
    set(name,natureNames[s.nature]);
    set(clock,Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'));
    this.panel.classList.toggle('urgent',seconds<=20);
    const dx=t.x-s.shipX,dz=t.z-s.shipZ;
    const distance=Math.round(Math.hypot(dx,dz));
    const delta=Math.round((Math.atan2(dx,-dz)*180/Math.PI-s.headingDeg+900)%360-180);
    const turn=Math.abs(delta)<4?'Ahead':(delta<0?'← ':'→ ')+Math.abs(delta)+'°';
    const range=distance<1000?distance+' m':(distance/1000).toFixed(1)+' km';
    const diversion=h?.diversion;
    this.alternate.hidden=!diversion;
    if(diversion){
      const course=Math.round((Math.atan2(diversion.x-s.shipX,s.shipZ-diversion.z)*180/Math.PI+360)%360)%360;
      set(this.alternate,'Optional · '+diversion.name+' · '+course+'° · '+Math.ceil(diversion.seconds)+'s');
    }
    set(order,f?f.villageName+' · '+Math.ceil(f.integrity*100)+'% safe':h!.objective);
    set(detail,h?.detail??'');
    set(course,turn+' · '+range+'   /   '+Math.round(s.score)+' pts');
    const progress=f?f.integrity:h!.progress;
    bar.style.transform='scaleX('+Math.max(0,Math.min(1,progress))+')';
    return delta;
  }
}

export function natureResult(s:HudSnapshot){
  const win=s.missionState==='victory',f=s.wildfire;
  const title=s.impactReason || (win?{
    precision:'Formation complete',cargo:'Cargo delivered',fire:'Wildfire contained',hurricane:'Storm survey complete',tag:'Air Tag victory',
    search:'Survivors safe',emergency:'Safe landing',canyon:'Canyon Run complete'
  }[s.nature!] : f && f.integrity<=0?'Village lost':s.nature==='tag'?'Air Tag complete':'Mission failed');
  if(win && s.nature==='canyon' && s.trial?.summary){
    return {title,summary:s.trial.summary+' · '+Math.round(s.score)+' points'};
  }
  const detail=f?f.villageName+' · '+Math.round(f.integrity*100)+'% safe':s.natureFlight?.objective??'Air Tag';
  return {title,summary:detail+' · '+Math.round(s.missionTime)+' s · '+Math.round(s.score)+' points'};
}
