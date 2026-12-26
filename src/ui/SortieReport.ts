import type {Debrief} from '../coop/MissionDirector';
import './sortie-report.css';

const roles={pilot:'Pilot',gunner:'Gunner',ops:'Ops'};
const categories={
  objectives:'Objectives',combat:'Combat',hull:'Hull',synergy:'Crew synergy',
  airmanship:'Airmanship',time:'Time'
};

function text(parent:HTMLElement,tag:string,value:string){
  const el=document.createElement(tag);
  el.textContent=value;
  parent.append(el);
  return el;
}

export class SortieReport {
  private readonly panel=document.createElement('details');
  private signature?:string;

  constructor(parent:HTMLElement){
    this.panel.id='sortie-report';
    this.panel.hidden=true;
    const summary=parent.querySelector('#end-summary');
    if(summary)summary.after(this.panel);
    else parent.append(this.panel);
  }

  update(report?:Debrief){
    // HUD snapshots may clone this report on every tick. Preserve focus,
    // disclosure state and scroll position until a different sortie arrives.
    const signature=report?JSON.stringify(report):undefined;
    if(signature===this.signature)return;
    this.signature=signature;
    const panel=this.panel;
    panel.hidden=!report;
    panel.open=false;
    panel.replaceChildren();
    delete panel.dataset.grade;
    if(!report)return;

    panel.dataset.grade=report.grade;
    const head=text(panel,'summary','');
    const grade=text(head,'span',report.grade);
    grade.id='sortie-grade';
    grade.setAttribute('aria-label','Grade '+report.grade);
    const main=text(head,'span','');
    const line=text(main,'span','');
    line.className='sortie-line';
    text(line,'strong','Grade '+report.gradePoints+' / 100');
    const ribbons=text(line,'span','');
    ribbons.id='sortie-ribbons';
    for(const medal of report.medals){
      const ribbon=text(ribbons,'span','');
      ribbon.dataset.medal=medal.id;
      ribbon.title=medal.name;
      ribbon.setAttribute('role','img');
      ribbon.setAttribute('aria-label',medal.name);
    }
    const best=report.callouts[report.mvp];
    text(main,'strong','Crew MVP · '+roles[report.mvp]).id='sortie-mvp';
    text(main,'span',best.text).className='sortie-note';
    text(head,'span','Breakdown').className='sortie-toggle';

    const body=text(panel,'div','');
    body.className='sortie-detail';
    text(body,'strong',report.headline);
    const score=text(body,'dl','');
    let bonus=report.gradePoints;
    for(const key of Object.keys(categories) as (keyof typeof categories)[]){
      const value=report.breakdown[key];
      text(score,'dt',categories[key]);
      text(score,'dd',String(value));
      bonus-=value;
    }
    // The director includes the difficulty bonus only in the overall grade.
    if(bonus>0){
      text(score,'dt','Difficulty');
      text(score,'dd','+'+bonus);
    }
    for(const medal of report.medals){
      const row=text(body,'div','');
      text(row,'strong',medal.name);
      text(row,'span',medal.citation);
    }
    for(const call of Object.values(report.callouts)){
      const row=text(body,'div','');
      text(row,'strong',roles[call.role]+' · '+call.title);
      text(row,'b',call.points+' pts');
      text(row,'span',call.text);
    }
  }
}
