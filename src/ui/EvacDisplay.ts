import type {HudSnapshot} from '../types';
import type {EvacHud} from '../game/EvacMission';
import './evac-hud.css';

function write(el:HTMLElement,value:string){
  if(el.textContent!==value)el.textContent=value;
}

function order(e:EvacHud,snap:HudSnapshot){
  if(e.team?.boarding)return e.team.boarding+' boarding · '+Math.floor(e.loading*100)+'%';
  if(e.phase==='extract' && e.team && !e.team.own)return 'Cover returning pilots · '+e.team.delivered+'/'+e.aboard+' safe';
  if(e.hint==='loading')return 'Hold steady · Boarding '+e.group+' · '+Math.floor(e.loading*100)+'%';
  if(e.hint==='slow')return 'Reduce power · Taxi '+Math.ceil(e.waterSpeed)+' kt / '+e.speedLimit+' kt max';
  if(e.hint==='land')return 'Touch down on water · Hold ≤ '+e.speedLimit+' kt.';
  if(snap.isOnWater && e.distance>500 && (e.phase==='extract' || (e.site>1 && e.seconds>e.window-25))){
    return 'Takeoff flaps · Full power · Lift at 49 kt';
  }
  if(e.phase==='extract')return 'Fly within '+e.radius+' m of the tender below 100 m.';
  if(snap.isOnWater)return 'Taxi '+Math.ceil(e.waterSpeed)+' kt · Within '+e.radius+' m at ≤ '+e.speedLimit+' kt';
  const cut=snap.speedKnots>78?700:500;
  if(e.distance<=cut)return 'Idle · Land short · Taxi within '+e.radius+' m at ≤ '+e.speedLimit+' kt.';
  return 'Idle at '+cut+' m · Land short of the raft · '+e.group+' waiting';
}

export function evacResult(e:EvacHud,snap:HudSnapshot){
  const won=snap.missionState==='victory';
  const title=won ? (e.aboard===e.total?'All evacuees safe':'Evacuation complete')
    : snap.hullRatio<=0?'Aircraft lost':!e.aboard?'Pickup windows closed':'Tender missed';
  const summary=(won?e.aboard+' of '+e.total+' delivered':e.aboard+' aboard · '+e.missed+' missed')+
    ' · '+Math.round(snap.missionTime)+' s in flight · '+snap.score+' points';
  return {title,summary};
}

/** Build once per debrief. An interrupted flight only lists concluded stops. */
export function renderManifest(panel:HTMLElement,e:EvacHud){
  write(panel.querySelector<HTMLElement>('#evac-route')!,e.routeName);
  write(panel.querySelector<HTMLElement>('#evac-condition')!,e.condition);
  const body=panel.querySelector('tbody')!;
  body.replaceChildren();
  for(const stop of e.log){
    const row=body.insertRow();
    row.dataset.outcome=stop.saved?'saved':'missed';
    const name=document.createElement('th');
    name.scope='row';
    name.textContent=stop.name;
    row.append(name);
    row.insertCell().textContent=stop.people+(stop.saved?' boarded':' missed');
    row.insertCell().textContent=stop.seconds.toFixed(1)+' s';
  }
  if(!e.log.length){
    const empty=body.insertRow().insertCell();
    empty.colSpan=3;
    empty.textContent='Flight ended before the first pickup.';
  }
}

/** One fixed card, with the same target colour as the chart and sea marker. */
export class EvacDisplay {
  private panel=document.createElement('section');
  private clock:HTMLElement;
  private heading:HTMLElement;
  private phase:HTMLElement;
  private course:HTMLElement;
  private orders:HTMLElement;
  private aboard:HTMLElement;
  private surge:HTMLElement;
  private fill:HTMLElement;
  private marker=document.createElement('div');
  private lastFill=-1;
  private lastTime=-1;
  private lastAboard=0;
  private lastMissed=0;
  private notice='';
  private noticeUntil=0;

  constructor(private root:HTMLElement){
    this.panel.id='evac-hud';
    this.panel.hidden=true;
    this.panel.innerHTML=`
      <header>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <path d="M2 21 9 9l3 2 3-2 7 12zM9 9l1 6 3-1 2 4M12 6V1M8 6 5 3m11 3 3-3"/>
        </svg>
        <span id="evac-heading">Evacuation</span><b id="evac-time"></b>
      </header>
      <div class="evac-track"><strong id="evac-site"></strong><strong id="evac-course"></strong></div>
      <div id="evac-orders"></div>
      <div class="evac-track"><span id="evac-aboard"></span><strong id="evac-surge"></strong></div>
      <div class="evac-progress"><div id="evac-fill"></div></div>`;
    const find=(id:string)=>this.panel.querySelector<HTMLElement>('#evac-'+id)!;
    this.clock=find('time');
    this.heading=find('heading');
    this.phase=find('site');
    this.course=find('course');
    this.orders=find('orders');
    this.aboard=find('aboard');
    this.surge=find('surge');
    this.fill=find('fill');
    this.marker.id='evac-marker';
    this.marker.hidden=true;
    this.marker.setAttribute('aria-hidden','true');
    root.append(this.panel,this.marker);
  }

  update(snap:HudSnapshot,time:string){
    const e=snap.volcano;
    if(!e){
      this.lastTime=-1;
      if(this.root.classList.contains('evac-flight')){
        this.root.classList.remove('evac-flight','evac-home');
        this.panel.hidden=this.marker.hidden=true;
      }
      return;
    }
    this.root.classList.toggle('evac-flight',true);
    if(snap.missionState!=='playing'){
      this.lastTime=-1;
      if(!this.panel.hidden)this.panel.hidden=this.marker.hidden=true;
      return;
    }
    const home=e.phase==='extract';
    this.root.classList.toggle('evac-home',home);
    if(this.panel.hidden)this.panel.hidden=false;
    this.panel.classList.toggle('urgent',e.seconds<=20);
    write(this.clock,time);
    write(this.heading,e.condition==='Standard'?'Evacuation':'Evacuation · '+e.condition);
    write(this.phase,home?'Tender':e.site+'/3 · '+e.name);
    const bearing=Math.atan2(e.x-snap.shipX,snap.shipZ-e.z)*180/Math.PI;
    const delta=(bearing-snap.headingDeg+900)%360-180;
    const turn=Math.abs(delta)<5?'↑':(delta<0?'← ':'→ ')+Math.round(Math.abs(delta))+'°';
    const range=e.distance>=1000?(e.distance/1000).toFixed(1)+' km':Math.round(e.distance)+' m';
    write(this.course,turn+' · '+range);
    // The clock pauses with the simulation and starts over on retry.
    const now=snap.missionTime;
    if(this.lastTime<0 || now<this.lastTime || e.aboard<this.lastAboard || e.missed<this.lastMissed){
      this.noticeUntil=0;
    }else if(e.aboard>this.lastAboard || e.missed>this.lastMissed){
      this.notice=e.aboard>this.lastAboard
        ? 'Rescue complete · '+(e.aboard-this.lastAboard)+' boarded'
        : 'Window closed · '+(e.missed-this.lastMissed)+' missed';
      this.noticeUntil=now+3;
    }
    this.lastTime=now;
    this.lastAboard=e.aboard;
    this.lastMissed=e.missed;
    if(e.distance<=e.radius || e.loading>0)this.noticeUntil=0;
    write(this.orders,now<this.noticeUntil?this.notice:order(e,snap));
    write(this.aboard,e.team?(home?e.team.delivered+'/'+e.aboard+' safe':e.aboard+'/'+e.total+' team')+' · '+e.team.own+' aboard'
      :e.aboard+'/'+e.total+' aboard'+(e.missed?' · '+e.missed+' missed':''));
    const ashfall=(e.ashfall??0)>.35 && e.surgeIn>8;
    write(this.surge,e.hazard>.1?'In ash':e.surgeIn<=0?'Surge active':ashfall?'Ashfall':'Surge in '+Math.ceil(e.surgeIn)+'s');
    this.panel.classList.toggle('danger',e.hazard>.1 || e.surgeIn<=5);
    const fill=Math.round(100*(e.loading>0?e.loading:e.seconds/e.window));
    if(this.lastFill!==fill){
      this.fill.style.transform='scaleX('+Math.min(1,Math.max(0,fill/100))+')';
      this.lastFill=fill;
    }
    const target=snap.objectives.find(o=>!o.completed && o.type===(home?'extract':'rescue') &&
      Math.abs(o.x-e.x)<1 && Math.abs(o.z-e.z)<1);
    const visible=target?.inFront && !snap.peekBehind && target.screenX>.04 && target.screenX<.96 &&
      target.screenY>.12 && target.screenY<.95 && e.distance>e.radius;
    if(this.marker.hidden===!!visible)this.marker.hidden=!visible;
    if(visible){
      this.marker.style.left=(target.screenX*100).toFixed(2)+'%';
      this.marker.style.top=(target.screenY*100).toFixed(2)+'%';
    }
    return delta;
  }
}
