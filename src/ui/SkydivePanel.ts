import {DZ_X,DZ_Z,DZ_RADIUS,type Skydive} from '../game/Skydive';
import './skydive.css';

const write=(el:HTMLElement,text:string)=>{if(el.textContent!==text)el.textContent=text;};

export class SkydivePanel {
  private readonly root=document.createElement('section');
  private readonly title:HTMLElement;
  private readonly hint:HTMLElement;
  private readonly agl:HTMLElement;
  private readonly distance:HTMLElement;
  private readonly bearing:HTMLElement;
  private readonly sink:HTMLElement;
  private readonly button:HTMLButtonElement;
  private readonly actionText:HTMLElement;
  private readonly keyHint:HTMLElement;
  private readonly brake:HTMLElement;
  private readonly held=new Map<number,[number,number]>();
  turn=0;
  drive=0;
  readonly reset=()=>{
    this.held.clear();
    this.turn=this.drive=0;
  };
  private readonly pauseWatch:MutationObserver;

  constructor(action:()=>void){
    const root=this.root;
    root.id='skydive-panel';
    root.hidden=true;
    root.setAttribute('aria-label','Skydive');
    root.innerHTML=`
      <div class="jump-card">
        <div class="jump-line"><strong></strong><span id="jump-bearing"></span></div>
        <div class="jump-stats">
          <div>Height AGL<b id="jump-agl"></b></div>
          <div>Descent<b id="jump-sink"></b></div>
          <div>Drop zone<b id="jump-distance"></b></div>
        </div>
        <div id="jump-hint" role="status"></div>
      </div>
      <div class="jump-controls">
        <div class="jump-steer">
          <button type="button" id="jump-left" aria-label="Turn left">◀</button>
          <button type="button" id="jump-right" aria-label="Turn right">▶</button>
        </div>
        <button type="button" id="jump-action"><span></span><kbd>Space</kbd></button>
        <div class="jump-steer">
          <button type="button" id="jump-forward" aria-label="Forward">▲<small>Drive</small></button>
          <button type="button" id="jump-flare">▼<small>Brake</small></button>
        </div>
      </div>`;
    const q=(selector:string)=>root.querySelector<HTMLElement>(selector)!;
    this.title=q('strong');
    this.agl=q('#jump-agl');
    this.sink=q('#jump-sink');
    this.bearing=q('#jump-bearing');
    this.distance=q('#jump-distance');
    this.hint=q('#jump-hint');
    this.button=root.querySelector<HTMLButtonElement>('#jump-action')!;
    this.keyHint=q('kbd');
    this.actionText=q('#jump-action span');
    this.brake=q('#jump-flare small');
    root.onpointerdown=e=>e.stopPropagation();
    root.onmousedown=e=>e.stopPropagation();
    this.button.onclick=()=>{
      if(!this.button.disabled&&!this.button.hidden)action();
      this.button.blur();
    };
    this.button.onkeydown=e=>{
      if(e.key==='Enter'||e.code==='Space'){
        e.stopPropagation();
        if(e.repeat)e.preventDefault();
      }
    };
    this.bind('#jump-left',-1,0);
    this.bind('#jump-right',1,0);
    this.bind('#jump-forward',0,1);
    this.bind('#jump-flare',0,-1);
    window.addEventListener('blur',this.reset);
    document.addEventListener('visibilitychange',this.reset);
    this.pauseWatch=new MutationObserver(this.reset);
    const lobby=document.getElementById('lobby-root');
    if(lobby)this.pauseWatch.observe(lobby,{attributeFilter:['class']});
    document.body.append(root);
  }

  private bind(selector:string,turn:number,drive:number){
    const button=this.root.querySelector<HTMLButtonElement>(selector)!;
    const sync=()=>{
      let x=0,y=0;
      for(const [horizontal,vertical] of this.held.values()){
        x+=horizontal;
        y+=vertical;
      }
      this.turn=Math.sign(x);
      this.drive=Math.sign(y);
    };
    button.onpointerdown=e=>{
      if(e.button!==0)return;
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      this.held.set(e.pointerId,[turn,drive]);
      sync();
    };
    button.onpointercancel=button.onlostpointercapture=button.onpointerup=(e:PointerEvent)=>{
      if(this.held.delete(e.pointerId))sync();
    };
    button.onkeydown=e=>{
      if(e.key==='Enter'||e.code==='Space'){
        e.preventDefault();
        e.stopPropagation();
        this.held.set(-1,[turn,drive]);
        sync();
      }
    };
    button.onkeyup=button.onblur=()=>{if(this.held.delete(-1))sync();};
  }

  key(label:string){
    write(this.keyHint,label);
  }

  briefing(hint:string,ready:boolean,agl?:number,distance?:number){
    if(this.root.dataset.phase!=='briefing'){
      this.reset();
      this.root.dataset.phase='briefing';
      this.root.hidden=false;
      this.button.hidden=false;
      write(this.actionText,'Jump');
    }
    const data=this.root.dataset;
    if(agl!==undefined&&data.agl!==agl.toFixed(0))data.agl=agl.toFixed(0);
    if(distance!==undefined&&data.distance!==distance.toFixed(0))data.distance=distance.toFixed(0);
    const range=distance===undefined?'':' · DZ '+data.distance+' m';
    write(this.title,(ready?'Clear to jump':'Jump run')+range);
    write(this.hint,hint);
    if(this.button.disabled===ready)this.button.disabled=!ready;
  }

  update(s:Skydive){
    const {phase,distance,agl}=s, data=this.root.dataset;
    if(data.phase!==phase){
      data.phase=phase;
      this.root.hidden=false;
      this.button.hidden=phase!=='freefall';
      this.button.disabled=phase!=='freefall';
      write(this.actionText,'Open chute');
      write(this.title,phase==='freefall'?'Freefall':phase==='opening'?'Opening':
        phase==='canopy'?'Under canopy':s.safe?'Landed':'Hard landing');
      if(phase==='landed')this.reset();
    }
    const angle=Math.atan2(DZ_X-s.x,s.z-DZ_Z)-s.yaw;
    const turn=Math.round(Math.atan2(Math.sin(angle),Math.cos(angle))*180/Math.PI);
    const metres=String(Math.ceil(distance)),height=String(Math.max(0,Math.ceil(agl)));
    if(data.agl!==height)data.agl=height;
    if(data.distance!==metres)data.distance=metres;
    if(data.bearing!==String(turn))data.bearing=String(turn);
    write(this.agl,height+' m');
    write(this.distance,metres+' m');
    write(this.sink,Math.max(0,-s.vy).toFixed(1)+' m/s');
    write(this.bearing,distance<1?'On target':Math.abs(turn)<4?'↑ DZ ahead':
      turn<0?'← DZ left '+(-turn)+'°':'DZ right '+turn+'° →');
    const flare=phase==='canopy'&&agl<=12;
    this.root.classList.toggle('jump-flare-now',flare);
    write(this.brake,phase==='canopy'?'Flare':'Brake');
    write(this.hint,phase==='landed'?s.score+' points':
      phase==='opening'?'Canopy deploying':
      phase==='freefall'?'Open early for range · Auto at 240 m':
      flare?'Hold ▼ to flare now':
      agl<45?'Prepare to flare at 12 m':
      distance<DZ_RADIUS?'Over the zone · Brake to slow':
      'Steer toward the zone · Flare at 12 m');
  }

  dispose(){
    this.reset();
    this.pauseWatch.disconnect();
    window.removeEventListener('blur',this.reset);
    document.removeEventListener('visibilitychange',this.reset);
    this.root.remove();
  }
}
