import type {HudSnapshot} from '../types';
import {raceTime,type TrialHud} from '../game/CircuitTrial';
import './circuit-trial.css';
import {lapReplay} from './LapReplay';

function text(node:HTMLElement,value:string){
  if(node.textContent!==value)node.textContent=value;
}
function advantage(ms:number){
  if(Math.abs(ms)<5)return 'Level';
  return (Math.abs(ms)/1000).toFixed(2)+' s '+(ms<0?'ahead':'behind');
}
function line(parent:HTMLElement,tag:'td'|'th',...items:string[]){
  const row=document.createElement('tr');
  for(const item of items){
    const cell=document.createElement(tag);
    cell.textContent=item;
    if(tag==='th')cell.scope='col';
    row.append(cell);
  }
  parent.append(row);
  return row;
}

export class CircuitDisplay {
  private readonly panel=document.createElement('section');
  private readonly report=document.createElement('section');
  private readonly split=document.createElement('strong');
  private readonly legend=document.createElement('div');
  private shown?:TrialHud;

  constructor(root:HTMLElement){
    this.panel.id='circuit-live';
    this.report.id='circuit-times';
    this.panel.hidden=this.report.hidden=true;
    this.panel.append(this.split,this.legend);
    root.querySelector('.hud-brand')!.append(this.panel);
    root.querySelector('#end-summary')!.after(this.report);
  }

  update(trial:TrialHud|undefined,state:HudSnapshot['missionState']){
    if(this.shown && (trial!==this.shown || state!=='victory')){
      this.report.querySelectorAll('details').forEach(item=>item.open=false);
      this.report.replaceChildren();
    }
    if(!trial){
      if(!this.panel.hidden)this.panel.hidden=true;
      if(!this.report.hidden)this.report.hidden=true;
      this.shown=undefined;
      return;
    }
    this.panel.hidden=state!=='playing';
    this.report.hidden=state!=='victory';
    if(state==='victory'){
      if(this.shown!==trial)this.finish(trial);
      this.shown=trial;
      return;
    }
    this.shown=undefined;
    if(state!=='playing')return;
    const n=trial.times.length;
    const last=trial.times[n-1];
    const best=trial.previous?.[n-1];
    const delta=best===undefined?0:last-best;
    this.panel.classList.toggle('ahead',delta<0);
    this.panel.classList.toggle('behind',delta>0);
    text(this.split,n?'Gate '+n+' · '+raceTime(last)+(best===undefined?'':' · '+advantage(delta))
      :trial.previous?'Best · '+raceTime(trial.previous[trial.previous.length-1]):'Set a personal best');
    text(this.legend,trial.practice?'Practice · Conditions changed':(trial.assisted?'Assisted':'Manual')+
      (trial.ghost?' · Racing your ghost':trial.previous?' · Splits vs best':' · First run'));
  }

  private finish(h:TrialHud){
    this.report.replaceChildren();
    const conditions=document.createElement('div');
    conditions.className='trial-class';
    conditions.textContent=(h.assisted?'Assisted':'Manual')+' · '+h.conditions+(h.sessionOnly?' · Saved in tab':'');
    this.report.append(conditions);
    if(h.replay)this.report.append(lapReplay(h.replay));
    if(h.leaders.length){
      const table=document.createElement('table');
      const caption=table.createCaption();
      caption.textContent='Local pilots · Matching conditions';
      for(const [i,r] of h.leaders.entries()){
        const rank=h.leaders.findIndex(v=>v.time===r.time)+1;
        const row=line(table,'td',String(rank),r.name+(r.own?' (you)':''),raceTime(r.time));
        if(r.own)row.className='pilot-time';
        if(i===0)row.classList.add('fastest');
      }
      this.report.append(table);
    }
    const details=document.createElement('details');
    const summary=document.createElement('summary');
    summary.textContent='Gate splits · '+h.times.length+' passed';
    const times=document.createElement('table');
    times.setAttribute('aria-label','Gate splits');
    line(times,'th','Gate','Sector','Elapsed','vs best');
    for(const [i,ms] of h.times.entries()){
      const best=h.previous?.[i];
      const delta=best===undefined?0:ms-best;
      const row=line(times,'td',String(i+1),raceTime(ms-(h.times[i-1]??0)),raceTime(ms),
        best===undefined?'—':advantage(delta));
      row.classList.toggle('ahead',delta<0);
      row.classList.toggle('behind',delta>0);
    }
    details.append(summary,times);
    this.report.append(details);
    this.report.scrollTop=0;
  }
}
