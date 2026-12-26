import type {TasmanRescueStatus} from '../game/TasmanRescue';
import './tasman-rescue.css';

const orders:Record<TasmanRescueStatus['phase'],[string,string,string]>={
  signal:['1 / 2 · Life raft','Send SOS now. Wait for the flare prompt.','Time left'],
  approach:['SOS received','Wait for the boat to reach 40 m.','Arrival'],
  flare:['2 / 2 · Mark your position','Press again to fire the flare.','Time left'],
  pickup:['Flare spotted','Stay in the raft for pickup.','Pickup'],
  saved:['Rescued','You’re aboard the rescue boat.',''],
  lost:['Rescue missed','The signal window closed.',''],
};
const crewOrders:typeof orders={
  signal:['1 / 2 · Life raft','Send SOS to your wingmen.','Time left'],
  approach:['SOS received','Wait for a Catalina within 100 m.','Time left'],
  flare:['2 / 2 · Catalina in range','Press again to fire the flare.','Time left'],
  pickup:['Flare spotted','Wait for a Catalina within 60 m.','Time left'],
  saved:['Rescued','You’re aboard the Catalina.',''],
  lost:['Rescue missed','The rescue window closed.',''],
};
const write=(el:HTMLElement,text:string)=>{if(el.textContent!==text)el.textContent=text;};
const range=(metres:number)=>metres>=99999?'—':
  metres>=1000?(metres/1000).toFixed(1)+' km':Math.ceil(metres)+' m';
const boarding=(hold:number)=>'Boarding · '+Math.min(3,hold).toFixed(1)+' / 3 s';

export class TasmanRescuePanel {
  private readonly root=document.createElement('section');
  private readonly button:HTMLButtonElement;
  private readonly title:HTMLElement;
  private readonly order:HTMLElement;
  private readonly timer:HTMLElement;
  private readonly clock:HTMLElement;
  private readonly distance:HTMLElement;
  private readonly rescuer:HTMLElement;
  private readonly action:HTMLElement;
  private readonly shortcut:HTMLElement;
  private progress=-1;

  constructor(onSignal:()=>void){
    const root=this.root;
    root.id='tasman-rescue';
    root.hidden=true;
    root.setAttribute('aria-label','Tasman sea rescue');
    root.innerHTML=`
      <div class="raft-timer">
        <small></small><strong id="raft-clock" role="timer"></strong>
      </div>
      <div class="raft-order" role="status" aria-atomic="true">
        <strong></strong><span></span>
      </div>
      <button type="button" id="raft-signal"><span></span><kbd></kbd></button>
      <div id="raft-distance" hidden><small>Rescue boat</small><strong></strong></div>`;
    const q=(selector:string)=>root.querySelector<HTMLElement>(selector)!;
    this.button=root.querySelector('button')!;
    this.title=q('.raft-order strong');
    this.order=q('.raft-order span');
    this.timer=q('.raft-timer small');
    this.clock=q('#raft-clock');
    this.distance=q('#raft-distance strong');
    this.rescuer=q('#raft-distance small');
    this.action=q('button span');
    this.shortcut=q('kbd');
    this.button.onpointerdown=e=>e.stopPropagation();
    this.button.onmousedown=e=>e.stopPropagation();
    this.button.onkeydown=e=>{
      if(e.key==='Enter'||e.code==='Space'){
        e.stopPropagation();
        if(e.repeat)e.preventDefault();
      }
    };
    this.button.onclick=()=>{
      if(!root.hidden&&!this.button.hidden)onSignal();
    };
    document.body.append(root);
  }

  update(status:TasmanRescueStatus,key:string){
    const {phase,seconds,distance,progress,human=false,hold=0}=status,root=this.root;
    const prompt=phase==='signal'||phase==='flare';
    const instructions=human?crewOrders:orders;
    // A departing wingman can hand the same approach back to the launch.
    if(root.dataset.phase!==phase||root.dataset.rescuer!==(human?'pilot':'boat')){
      root.dataset.phase=phase;
      root.dataset.rescuer=human?'pilot':'boat';
      const [title,order,label]=instructions[phase];
      write(this.title,title);
      write(this.order,order);
      write(this.timer,label);
      write(this.rescuer,human?'Catalina':'Rescue boat');
      this.timer.parentElement!.hidden=!label;
      this.button.hidden=!prompt;
      this.distance.parentElement!.hidden=phase!=='approach'&&phase!=='pickup';
      write(this.action,phase==='flare'?'Fire flare':'Send SOS');
      root.hidden=false;
    }
    if(human&&phase==='pickup')write(this.order,hold>0?boarding(hold):crewOrders.pickup[1]);
    if(prompt)write(this.shortcut,key&&key!=='Unbound'?key:'');
    root.classList.toggle('raft-urgent',prompt&&seconds<=5);
    write(this.clock,Math.ceil(seconds)+' s');
    write(this.distance,range(distance));
    const percent=Math.round(progress*100);
    if(this.progress!==percent){
      this.progress=percent;
      root.style.setProperty('--raft-progress',percent+'%');
    }
  }

  dispose(){
    this.button.onclick=null;
    this.root.remove();
  }
}

/** Relative bearings give the pilot a turn direction on either side of the channel. */
export class TasmanPilotPanel {
  private readonly root=document.createElement('section');
  private readonly course:HTMLElement;
  private readonly clock:HTMLElement;
  private readonly order:HTMLElement;

  constructor(){
    const root=this.root;
    root.id='tasman-pilot';
    root.hidden=true;
    root.setAttribute('aria-label','Life raft pickup');
    root.innerHTML=`
      <div><strong></strong><span role="timer"></span></div>
      <div role="status"></div>`;
    this.course=root.querySelector('strong')!;
    this.clock=root.querySelector('span')!;
    this.order=root.querySelector('[role=status]')!;
    document.body.append(root);
  }

  update(status:TasmanRescueStatus,distance:number,relativeBearingDegrees:number,speedKnots:number,wet:boolean){
    const {phase,human,seconds,hold=0}=status,root=this.root;
    const done=phase==='saved'||phase==='lost';
    const turn=Math.round(relativeBearingDegrees);
    const direction=Math.abs(turn)<4?'↑ Ahead':(turn<0?'← Left ':'Right → ')+Math.abs(turn)+'°';
    const slow=speedKnots<=12*1.94384;
    const near=distance<=60;
    const collecting=wet&&near&&slow;
    const cover=!human||(hold>0&&!collecting);
    const instruction=phase==='saved'?'Crew rescued':phase==='lost'?'Rescue time expired':
      cover?'Fly cover · Keep clear of pickup':
      phase==='signal'?'Stand by for SOS':
      phase==='flare'?(wet?'Watch for the flare · Idle':'Flare requested · Land near raft'):
      phase==='pickup'&&collecting?hold>0?boarding(hold):'Idle within 60 m for 3 s':
      !wet?(distance>650?'Intercept · Descend for a water landing':
        phase==='pickup'?'Land on water · Taxi within 60 m':'Land on water · Approach within 100 m'):
      phase==='approach'?'Taxi within 100 m for flare':
      !near?'Taxi within 60 m · Slow to 23 kt':
      !slow?'Idle · Slow to 23 kt':'Hold position · Watch for the flare';

    if(root.hidden)root.hidden=false;
    const data=root.dataset;
    if(data.phase!==phase)data.phase=phase;
    const metres=String(Math.ceil(distance)),speed=speedKnots.toFixed(1);
    if(data.distance!==metres)data.distance=metres;
    if(data.bearing!==String(turn))data.bearing=String(turn);
    if(data.speed!==speed)data.speed=speed;
    if(data.wet!==String(wet))data.wet=String(wet);
    if(data.hold!==hold.toFixed(1))data.hold=hold.toFixed(1);
    root.classList.toggle('raft-urgent',!done&&seconds<=10);
    const speedLabel=wet&&!cover?' · '+Math.round(speedKnots)+' kt':'';
    write(this.course,done?'Tasman rescue':'Raft · '+range(distance)+(distance<10?'':' · '+direction)+speedLabel);
    write(this.clock,done?'':Math.ceil(seconds)+' s');
    write(this.order,instruction);
  }

  dispose(){this.root.remove();}
}
