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
const write=(el:HTMLElement,text:string)=>{if(el.textContent!==text)el.textContent=text;};

export class TasmanRescuePanel {
  private readonly root=document.createElement('section');
  private readonly button:HTMLButtonElement;
  private readonly title:HTMLElement;
  private readonly order:HTMLElement;
  private readonly timer:HTMLElement;
  private readonly clock:HTMLElement;
  private readonly distance:HTMLElement;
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
    const {phase,seconds,distance,progress}=status,root=this.root;
    const prompt=phase==='signal'||phase==='flare';
    if(root.dataset.phase!==phase){
      root.dataset.phase=phase;
      const [title,order,label]=orders[phase];
      write(this.title,title);
      write(this.order,order);
      write(this.timer,label);
      this.timer.parentElement!.hidden=!label;
      this.button.hidden=!prompt;
      this.distance.parentElement!.hidden=phase!=='approach'&&phase!=='pickup';
      write(this.action,phase==='flare'?'Fire flare':'Send SOS');
      root.hidden=false;
    }
    if(prompt)write(this.shortcut,key&&key!=='Unbound'?key:'');
    root.classList.toggle('raft-urgent',prompt&&seconds<=5);
    write(this.clock,Math.ceil(seconds)+' s');
    write(this.distance,Math.ceil(distance)+' m');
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
