import type {RaceFrame,RaceRow} from '../game/CanyonRound';
import {raceTime} from '../game/CircuitTrial';

type Race=RaceFrame & {local:string};
const set=(el:HTMLElement,text:string)=>{if(el.textContent!==text)el.textContent=text;};
const penalty=(r:RaceRow)=>r.penalty?'+'+r.penalty/1000+' s':'';

export class CanyonRaceDisplay{
  private strip=document.createElement('section');
  private countdown=document.createElement('div');
  private results:HTMLTableElement;
  private fields:HTMLElement[];

  constructor(panel:HTMLElement,root:HTMLElement){
    this.strip.id='canyon-race';
    this.strip.innerHTML='<span id="canyon-rank"></span><span id="canyon-clock"></span><span id="canyon-penalty"></span><span id="canyon-rival"></span><span id="canyon-wait"></span>';
    this.fields=Array.from(this.strip.querySelectorAll('span'));
    this.countdown.id='canyon-countdown';
    this.strip.hidden=this.countdown.hidden=true;
    panel.append(this.strip);
    root.append(this.countdown);
    this.results=root.querySelector<HTMLTableElement>('#canyon-results')!;
  }

  update(frame:Race|undefined,active:boolean){
    if(!frame){
      if(!this.strip.hidden || !this.countdown.hidden || !this.results.hidden){
        this.strip.hidden=this.countdown.hidden=this.results.hidden=true;
      }
      return false;
    }
    const {elapsed,rows,local}=frame;
    const index=rows.findIndex(r=>r.id===local),me=rows[index];
    if(active)this.results.hidden=true;
    else if(this.results.hidden)this.finish(frame);
    this.strip.hidden=!active || !me;
    this.countdown.hidden=!active || elapsed>750 || frame.done;
    if(!this.countdown.hidden)set(this.countdown,elapsed===-6000?'Ready':elapsed<0?String(Math.ceil(-elapsed/1000)):'GO');
    if(this.strip.hidden)return false;

    const [rank,clock,extra,rival,wait]=this.fields;
    set(rank,'P'+(index+1)+' / '+rows.length);
    set(clock,'Time '+raceTime(me.state==='finished'?me.ms+me.penalty:Math.max(0,elapsed)));
    set(extra,penalty(me));
    if(me.state!=='racing'){
      const left=rows.filter(r=>r.state==='racing').length;
      set(wait,(me.state==='finished'?'Finished':'Out')+(left?' · Waiting for '+left+' pilot'+(left===1?'':'s'):''));
      set(rival,'');
      return true;
    }
    set(wait,'');
    // Compare range to the same gate only. Never treat it as a time gap.
    const near=(r:RaceRow)=>Math.abs(r.gates-me.gates)*100000+Math.abs(r.distance-me.distance);
    const ahead=rows[index-1],behind=rows[index+1];
    const other=behind?.state==='racing' && (ahead?.state!=='racing' || near(behind)<near(ahead))?behind:ahead;
    let gap='';
    if(other && elapsed>=0){
      const gates=Math.abs(me.gates-other.gates);
      const amount=gates?gates+' gate'+(gates===1?'':'s'):Math.abs(me.distance-other.distance)+' m';
      gap=other.state==='finished'?'Finished':me.distance===99999 || other.distance===99999?'Racing':
        amount+' '+(other===ahead?'ahead':'behind');
      gap=other.name+' · '+gap;
    }
    set(rival,gap);
    return false;
  }

  private finish({rows,local}:Race){
    const body=this.results.tBodies[0];
    body.replaceChildren();
    rows.forEach((r,i)=>{
      const row=body.insertRow(),mine=r.id===local,finished=r.state==='finished';
      if(mine)row.className='local';
      for(const value of [finished?String(i+1):'—',r.name+(mine?' (you)':''),penalty(r)||'—',
        finished?raceTime(r.ms+r.penalty):'DNF · '+r.gates+' gates']){
        row.insertCell().textContent=value;
      }
    });
    this.results.hidden=false;
    this.results.parentElement!.scrollTop=0;
  }
}
