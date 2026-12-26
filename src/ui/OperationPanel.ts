import {activeProfile} from '../game/Profiles.ts';
import {
  DISPATCH_ROUTES,dispatchPreview,dispatchRead,dispatchStart,
  type DispatchRoute,type DispatchState,
} from '../game/DispatchChain.ts';
import {natureNames} from '../game/FlightLabels.ts';
import {pacificMaps} from '../world/PacificMaps.ts';
import './operation-panel.css';

function write(node:HTMLElement,text:string){
  if(node.textContent!==text)node.textContent=text;
}

/** Browsing an operation never creates or replaces a pilot's saved flight. */
export class OperationPanel {
  private pilot='';
  private route:DispatchRoute='storm';
  private saved?:DispatchState;
  private preview?:DispatchState;
  private readonly picker:HTMLSelectElement;
  private readonly heading:HTMLElement;
  private readonly leg:HTMLElement;
  private readonly total:HTMLElement;
  private readonly mission:HTMLElement;
  private readonly region:HTMLElement;
  private readonly orders:HTMLElement;
  private readonly notice:HTMLElement;
  private readonly result:HTMLElement;
  private readonly stages:HTMLElement[];

  constructor(container:HTMLElement,onChange:()=>void){
    container.innerHTML=`<section class="operation-card" aria-label="Operation route">
      <div id="operation-result" hidden></div>
      <label class="operation-route"><span>Route</span><select id="operation-route"></select></label>
      <div class="operation-status" aria-live="polite" aria-atomic="true">
        <div class="operation-tally"><strong id="operation-step"></strong><span id="operation-score"></span></div>
        <ol class="operation-strip" aria-label="Flight progress"><li></li><li></li><li></li></ol>
        <div class="operation-flight"><strong id="operation-mission"></strong><span id="operation-map"></span></div>
        <div id="operation-brief"></div>
        <div id="operation-save" hidden></div>
      </div>
    </section>`;
    this.picker=container.querySelector<HTMLSelectElement>('#operation-route')!;
    for(const route of DISPATCH_ROUTES)this.picker.add(new Option(route.title,route.id));
    const get=(selector:string)=>container.querySelector<HTMLElement>(selector)!;
    this.heading=get('.operation-route span');
    this.leg=get('#operation-step');
    this.total=get('#operation-score');
    this.mission=get('#operation-mission');
    this.region=get('#operation-map');
    this.orders=get('#operation-brief');
    this.notice=get('#operation-save');
    this.result=get('#operation-result');
    this.stages=Array.from(container.querySelectorAll('.operation-strip li'));
    this.picker.addEventListener('change',()=>{
      const selected=DISPATCH_ROUTES.find(r=>r.id===this.picker.value);
      if(!selected || this.started || selected.id===this.route)return;
      this.route=selected.id;
      this.render();
      onChange();
    });
    this.render();
  }

  get started(){return !!this.saved && !this.saved.complete;}
  get completed(){return !!this.saved?.complete;}
  get state():DispatchState|undefined{return this.preview;}

  launch():DispatchState{
    this.render();
    if(this.saved && !this.saved.complete)return this.saved;
    const state=dispatchStart(this.pilot,this.route);
    this.render();
    return state;
  }

  render(){
    const id=activeProfile().id;
    const saved=dispatchRead(id);
    if(this.pilot!==id || (saved && this.saved?.token!==saved.token)){
      this.route=saved?.route??'storm';
    }
    this.pilot=id;
    this.saved=saved;
    const active=saved && !saved.complete?saved:undefined;
    const plan=active??dispatchPreview(id,this.route);
    this.preview=plan;
    this.picker.disabled=!!active;
    if(this.picker.value!==plan.route)this.picker.value=plan.route;
    write(this.heading,this.completed?'Next route':'Route');
    this.result.hidden=!this.completed;
    write(this.result,saved?.complete?saved.title+' · '+saved.summary:'');
    write(this.leg,'Flight '+plan.step+' of 3');
    write(this.total,plan.results.length?plan.wins+' won · '+plan.score.toLocaleString()+' pts':'PBY Catalina');
    this.total.dataset.aircraft=String(!plan.results.length);
    for(const [i,tile] of this.stages.entries()){
      const past=plan.results[i],current=i===plan.step-1;
      const status=past?(past.success?'won':'lost'):current?'current':'next';
      if(tile.dataset.state!==status)tile.dataset.state=status;
      const text=past?natureNames[past.mission]+(past.success?' completed':' failed'):current?'Current flight':'Upcoming flight';
      tile.setAttribute('aria-label','Flight '+(i+1)+' · '+text);
      tile.title=text;
      write(tile,past?(past.success?'✓':'×'):String(i+1));
    }
    write(this.mission,natureNames[plan.next!]);
    write(this.region,pacificMaps[plan.map].name);
    write(this.orders,plan.brief);
    this.notice.hidden=!plan.sessionOnly;
    write(this.notice,plan.sessionOnly?'Progress lasts for this tab only.':'');
  }
}
