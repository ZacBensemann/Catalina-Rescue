import type {HudSnapshot} from '../types';
import {fjordLockSeconds} from '../game/FjordRoutes.ts';
import './fjord-display.css';

type View=NonNullable<HudSnapshot['fjord']>;

function text(node:HTMLElement,value:string){
  if(node.textContent!==value)node.textContent=value;
}

function clock(seconds:number){
  const remaining=Math.max(0,Math.ceil(seconds));
  return Math.floor(remaining/60)+':'+String(remaining%60).padStart(2,'0');
}

export function fjordResult(r:View,impact?:string){
  const safe=r.phase==='safe';
  const title=safe?'Escaped the fjord':r.reason==='tagged'?'Fighter lock':r.reason==='timeout'?'Time expired':'Flight ended';
  const detail=safe?'Escaped in '+clock(360-r.seconds):
    r.reason==='tagged'?(r.targetName && r.targetName!=='You'?r.targetName+' was tracked':'Tracked')+' for '+fjordLockSeconds(r.routeIndex)+' s':
    r.reason==='timeout'?'Missed '+r.name:impact||'Route incomplete';
  return {title,summary:r.routeName+' · '+detail+' · '+(safe?r.total:r.point)+'/'+r.total+' markers · '+r.score+' points'};
}

export class FjordDisplay {
  private panel=document.createElement('section');
  private leg=document.createElement('span');
  private timer=document.createElement('time');
  private objective=document.createElement('strong');
  private course=document.createElement('div');
  private altitude=document.createElement('div');
  private bonus=document.createElement('div');
  private threat=document.createElement('div');
  private meter=document.createElement('progress');
  private beacon=document.createElement('div');
  private contacts=[document.createElement('div'),document.createElement('div')];

  constructor(root:HTMLElement){
    this.panel.id='fjord-pursuit';
    this.panel.setAttribute('aria-label','Fjord Pursuit');
    this.timer.id='fjord-timer';
    this.objective.id='fjord-objective';
    this.course.id='fjord-course';
    this.altitude.id='fjord-altitude';
    this.bonus.id='fjord-bonus';
    this.threat.id='fjord-threat';
    this.meter.id='fjord-lock';
    this.meter.setAttribute('aria-label','Fighter lock');
    this.meter.max=1;
    this.beacon.id='fjord-beacon';
    this.beacon.setAttribute('aria-hidden','true');
    this.panel.hidden=this.beacon.hidden=true;
    this.panel.append(this.leg,this.timer,this.objective,this.course,this.altitude,this.bonus,this.threat,this.meter);
    for(const contact of this.contacts){
      contact.className='fjord-contact';
      contact.hidden=true;
      contact.setAttribute('aria-hidden','true');
    }
    root.append(this.panel,this.beacon,...this.contacts);
  }

  // Only the engine can see terrain occlusion. Never reuse stale fighter
  // positions or extrapolate through a ridge after losing the sight line.
  private rear(visible:View['contacts']){
    for(let i=0;i<this.contacts.length;i++){
      const el=this.contacts[i],pos=visible?.[i];
      if(!pos || !(pos.x>.02 && pos.x<.98 && pos.y>.025 && pos.y<.975) ||
          !Number.isFinite(pos.distance) || pos.distance<=0){
        if(!el.hidden)el.hidden=true;
        continue;
      }
      if(el.hidden)el.hidden=false;
      const other=visible?.[1-i];
      const close=other && Math.abs(pos.x-other.x)*innerWidth<56 && Math.abs(pos.y-other.y)*innerHeight<36;
      const below=pos.y<.13 || (close && (pos.y>other.y || pos.y===other.y && i===1) && pos.y<.88);
      el.classList.toggle('below',!!below);
      el.style.left=pos.x*100+'%';
      el.style.top=pos.y*100+'%';
      text(el,Math.round(pos.distance)+' m');
    }
  }

  update(s:HudSnapshot){
    const r=s.fjord,p=this.panel;
    if(r && p.dataset.phase!==r.phase)p.dataset.phase=r.phase;
    if(!r || s.missionState!=='playing' || r.phase==='safe' || r.phase==='lost'){
      if(!p.hidden)p.hidden=true;
      if(!this.beacon.hidden)this.beacon.hidden=true;
      this.rear(undefined);
      return;
    }
    if(p.hidden)p.hidden=false;
    const recon=r.phase==='recon',index=r.point+1;
    this.rear(s.peekBehind && !recon?r.contacts:undefined);
    if(p.dataset.point!==String(r.point))p.dataset.point=String(r.point);
    text(this.leg,(recon?'RECON':'ESCAPE')+'  '+index+'/'+r.total+'  ·  '+r.score+' PTS');
    text(this.timer,clock(r.seconds));
    p.classList.toggle('urgent',r.seconds<=30);
    text(this.objective,recon?r.objective:r.name);
    const delta=((r.bearing-s.headingDeg+540)%360+360)%360-180;
    const turn=Math.abs(delta)<6?'↑ Ahead':(delta<0?'← Left ':'Right → ')+Math.round(Math.abs(delta))+'°';
    const track=String((Math.round(r.bearing)%360+360)%360).padStart(3,'0')+'°';
    const distance=r.distance>=1000?(r.distance/1000).toFixed(1)+' km':Math.round(r.distance)+' m';
    text(this.course,turn+' · '+track+' · '+distance);
    const height=s.airfield?.asl??s.altitudeMeters;
    p.classList.toggle('high',height>300);
    text(this.altitude,(height>300?'Descend below 300 m':'Pass within '+r.radius+' m · Below 300 m')+
      (height>300?' · '+Math.round(height)+' m ASL':''));
    const locked=r.lock>0;
    text(this.bonus,'Aim for '+r.y+' m ASL · +50 pts');
    const local=locked && (!r.targetName || r.targetName==='You');
    p.classList.toggle('tracked',local);
    p.classList.toggle('wing-tracked',locked && !local);
    if(this.threat.hidden!==recon)this.threat.hidden=recon;
    if(this.meter.hidden!==!locked)this.meter.hidden=!locked;
    if(this.meter.value!==r.lock)this.meter.value=r.lock;
    if(locked){
      const left=(Math.ceil(fjordLockSeconds(r.routeIndex)*10*(1-r.lock)-1e-8)/10).toFixed(1)+' s';
      text(this.threat,(local?'Bank sharply · Lock in ':r.targetName+' · Lock in ')+left);
    }else text(this.threat,r.hunters.length?'Evade in mist or behind ridges':'Follow the markers');

    const {x,y,inFront}=r.screen;
    const hide=!!s.peekBehind || !inFront || !(x>.09 && x<.91 && y>.16 && y<.81) || r.distance<r.radius*.6;
    if(this.beacon.hidden!==hide)this.beacon.hidden=hide;
    if(!hide){
      const raised=s.cameraMode==='chase' && Math.abs(x-.5)<.24 && y>.41 && y<.72;
      this.beacon.classList.toggle('raised',raised);
      this.beacon.style.left=x*100+'%';
      this.beacon.style.top=y*100+'%';
      text(this.beacon,recon?'SCOUT':index===r.total?'EXIT':'PASS '+index);
    }
    if(!s.peekBehind)return delta;
  }
}
