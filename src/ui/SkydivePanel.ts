import {DZ_RADIUS,type Skydive} from '../game/Skydive';
import './skydive.css';

const write=(el:HTMLElement,text:string)=>{if(el.textContent!==text)el.textContent=text;};

function guidance(s:Skydive,turn:number){
  if(s.phase==='landed')return s.score+' points';
  if(s.phase==='opening')return 'Canopy deploying';
  const inside=s.distance<=DZ_RADIUS;
  // Estimate a straight-in glide to field elevation, not the terrain under
  // the jumper. Ground clearance still governs the reserve and final flare.
  const height=s.y-s.zone.y;
  if(s.phase==='freefall'){
    // Opening at terminal speed can consume about 55 m in two seconds.
    // Allow extra height for a turn or a late response to the cue.
    if(s.distance>300 && s.distance>(height-85)*7/5.5)return 'Open now for a longer glide';
    if(!inside && Math.abs(turn)>12)return 'Turn toward the DZ · Auto at 240 m';
    if(inside)return 'Over the DZ · Brake to limit drift';
    return s.distance>300?'Open early for range · Auto at 240 m':'Auto chute at 240 m AGL';
  }
  if(s.agl<=12)return 'Hold ▼ to flare now';
  if(s.manoeuvre==='roll')return 'Centre steering and release drive';
  if(s.manoeuvre==='spiral')return 'Release the turn to level out';
  if(s.manoeuvre==='stall')return 'Ease off the brake to regain lift';
  if(s.manoeuvre==='recovery')return 'Centre controls to regain glide';
  if(s.manoeuvre==='dive'&&s.agl>150&&s.drive>.9)
    return s.airspeed>=21?'Keep driving + turn fully to roll':'Build to 21 m/s to roll';
  // Leave room to coast while braking. Only recommend a precision pass
  // when facing the centre with enough clearance to stop and flare.
  if(inside){
    if(s.agl>24 && Math.abs(turn)<15 && s.distance>6+.8*s.speed)return 'Ease off drive · Aim for centre';
    return s.speed>1?'Over the DZ · Tap ▼ to brake':'Over the DZ · Ease off the brake';
  }
  if(s.agl<26)return 'Ease off drive · Flare at 12 m';
  if(Math.abs(turn)>12)return 'Turn toward the DZ before driving';
  // At neutral the canopy travels 7 m per 5.5 m of descent. Allow a
  // little slack near the centre so the cue won't oscillate under drive.
  const glide=(height-12)*7/5.5;
  if(s.distance>glide+18)return 'Drive ▲ for range · Flare at 12 m';
  return 'Glide toward the DZ · Flare at 12 m';
}

const canopyTitle={
  glide:'Under canopy',dive:'Dive',spiral:'Spiral',roll:'Roll',
  flare:'Braking',stall:'Stall',recovery:'Recovering',
};

export class SkydivePanel {
  private readonly root=document.createElement('section');
  private readonly title:HTMLElement;
  private readonly hint:HTMLElement;
  private readonly agl:HTMLElement;
  private readonly distance:HTMLElement;
  private readonly bearing:HTMLElement;
  private readonly sink:HTMLElement;
  private readonly airspeed:HTMLElement;
  private readonly leftKey:HTMLElement;
  private readonly rightKey:HTMLElement;
  private readonly driveKey:HTMLElement;
  private readonly brakeKey:HTMLElement;
  private readonly button:HTMLButtonElement;
  private readonly actionText:HTMLElement;
  private readonly keyHint:HTMLElement;
  private readonly camera:HTMLButtonElement;
  private readonly nextView:HTMLElement;
  private readonly cameraKey:HTMLElement;
  private readonly look:HTMLElement;
  private readonly brake:HTMLElement;
  private readonly held=new Map<number,[number,number]>();
  turn=0;
  drive=0;
  toggleRequested=false;
  readonly reset=()=>{
    this.held.clear();
    this.turn=this.drive=0;
    this.toggleRequested=false;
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
          <div>Airspeed<b id="jump-airspeed"><span></span> <small>m/s</small></b></div>
          <div>Descent<b id="jump-sink"><span></span> <small>m/s</small></b></div>
          <div>Drop zone<b id="jump-distance"></b></div>
        </div>
        <div id="jump-hint" role="status"></div>
      </div>
      <div class="jump-view">
        <button type="button" id="jump-camera">
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M3 6h4l2-3h6l2 3h4v14H3z"/><circle cx="12" cy="13" r="4"/>
          </svg>
          <span>Change view</span><kbd hidden></kbd>
        </button>
        <span id="jump-look" hidden></span>
      </div>
      <div class="jump-controls">
        <div class="jump-steer">
          <button type="button" id="jump-left" aria-label="Turn left" aria-describedby="jump-left-key">◀<small>Left</small><kbd id="jump-left-key" hidden></kbd></button>
          <button type="button" id="jump-right" aria-label="Turn right" aria-describedby="jump-right-key">▶<small>Right</small><kbd id="jump-right-key" hidden></kbd></button>
        </div>
        <button type="button" id="jump-action"><span></span><kbd>Space</kbd></button>
        <div class="jump-steer">
          <button type="button" id="jump-forward">▲<small>Drive</small><kbd hidden></kbd></button>
          <button type="button" id="jump-flare">▼<small>Brake</small><kbd hidden></kbd></button>
        </div>
      </div>`;
    const q=(selector:string)=>root.querySelector<HTMLElement>(selector)!;
    this.title=q('strong');
    this.agl=q('#jump-agl');
    this.sink=q('#jump-sink span');
    this.airspeed=q('#jump-airspeed span');
    this.leftKey=q('#jump-left-key');
    this.rightKey=q('#jump-right-key');
    this.driveKey=q('#jump-forward kbd');
    this.brakeKey=q('#jump-flare kbd');
    this.bearing=q('#jump-bearing');
    this.distance=q('#jump-distance');
    this.hint=q('#jump-hint');
    this.button=root.querySelector<HTMLButtonElement>('#jump-action')!;
    this.keyHint=q('#jump-action kbd');
    this.camera=root.querySelector<HTMLButtonElement>('#jump-camera')!;
    this.nextView=q('#jump-camera span');
    this.cameraKey=q('#jump-camera kbd');
    this.look=q('#jump-look');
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
    // A second finger can switch views while the first holds a steering
    // button. Ignore the compatibility click generated by the same tap.
    let touched=false;
    this.camera.onpointerdown=e=>{
      touched=e.pointerType==='touch';
      if(touched){
        e.preventDefault();
        this.toggleRequested=true;
      }
    };
    this.camera.onmousedown=e=>e.preventDefault();
    this.camera.onclick=e=>{
      const source=(e as PointerEvent).pointerType;
      if(source==='touch'||(!source&&touched&&e.detail>0))return;
      this.toggleRequested=true;
    };
    this.camera.onkeydown=this.button.onkeydown;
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
    this.shortcut(this.keyHint,label);
  }

  steering(left:string,right:string,drive:string,brake:string){
    this.shortcut(this.leftKey,left);
    this.shortcut(this.rightKey,right);
    this.shortcut(this.driveKey,drive);
    this.shortcut(this.brakeKey,brake);
  }

  private shortcut(node:HTMLElement,label:string){
    const hidden=!label||label==='Unbound';
    if(node.hidden!==hidden)node.hidden=hidden;
    write(node,hidden?'':label);
  }

  controls(cameraLabel:string,lookLabel:string,chase:boolean){
    const view=chase?'chase':'first-person';
    if(this.root.dataset.view!==view){
      this.root.dataset.view=view;
      const destination=chase?'First person':'Chase view';
      write(this.nextView,destination);
      this.camera.setAttribute('aria-label','Switch to '+destination.toLowerCase()+', current view '+view);
    }
    this.shortcut(this.cameraKey,cameraLabel);
    // Auto input can report keyboard bindings even while the touch HUD is active.
    const drag=document.documentElement.classList.contains('touch-flight')||lookLabel==='Drag';
    this.shortcut(this.look,drag?'Drag to look around':
      lookLabel && lookLabel!=='Unbound'?'Look around · '+lookLabel:'');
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
    const angle=Math.atan2(s.zone.x-s.x,s.z-s.zone.z)-s.yaw;
    if(phase==='canopy'){
      write(this.title,agl<=12?'Final approach':canopyTitle[s.manoeuvre]);
    }
    const turn=Math.round(Math.atan2(Math.sin(angle),Math.cos(angle))*180/Math.PI);
    const metres=String(Math.ceil(distance)),height=String(Math.max(0,Math.ceil(agl)));
    if(data.agl!==height)data.agl=height;
    if(data.distance!==metres)data.distance=metres;
    if(data.bearing!==String(turn))data.bearing=String(turn);
    write(this.agl,height+' m');
    write(this.distance,metres+' m');
    // Never round up to the 21 m/s roll threshold while still below it.
    write(this.airspeed,(Math.floor(s.airspeed*10)/10).toFixed(1));
    write(this.sink,Math.max(0,-s.vy).toFixed(1));
    const inside=distance<=DZ_RADIUS;
    this.root.classList.toggle('jump-inside',inside);
    write(this.bearing,phase==='landed'?(inside?'Inside DZ':'Outside DZ'):
      distance<1?'On target':Math.abs(turn)<4?'↑ DZ ahead':
      turn<0?'← DZ left '+(-turn)+'°':'DZ right '+turn+'° →');
    const flare=phase==='canopy'&&agl<=12;
    this.root.classList.toggle('jump-flare-now',flare);
    write(this.brake,flare?'Flare':'Brake');
    write(this.hint,guidance(s,turn));
  }

  dispose(){
    this.reset();
    this.pauseWatch.disconnect();
    window.removeEventListener('blur',this.reset);
    document.removeEventListener('visibilitychange',this.reset);
    this.root.remove();
  }
}
