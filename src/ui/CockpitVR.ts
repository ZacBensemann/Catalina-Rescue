import './cockpit-vr.css';

type VRState='starting'|'active'|'idle';

/** Only the engine owns the XR session. In particular, starting it must
 * remain on the same user gesture as the confirm button. */
export class CockpitVR {
  private readonly button=document.createElement('button');
  private readonly brief=document.createElement('dialog');
  private readonly feedback=document.createElement('div');
  private readonly recenter:HTMLElement;
  private enabled=false;
  private supported=false;
  private briefed=false;
  private phase:VRState='idle';
  private probe=0;
  private key='';
  private timer?:number;
  get briefing(){return this.brief.open;}

  constructor(parent:HTMLElement){
    const button=this.button, brief=this.brief, feedback=this.feedback;
    button.id='btn-hud-vr';
    button.className='hud-btn';
    button.type='button';
    button.hidden=true;
    button.dataset.vr='idle';
    button.textContent='Enter VR';
    const actions=parent.querySelector('.hud-actions')??parent;
    actions.insertBefore(button,actions.querySelector('#btn-hud-settings'));
    feedback.id='cockpit-vr-status';
    feedback.setAttribute('role','status');
    feedback.setAttribute('aria-atomic','true');
    parent.append(feedback);
    brief.id='cockpit-vr-brief';
    brief.setAttribute('aria-labelledby','cockpit-vr-title');
    brief.setAttribute('aria-describedby','cockpit-vr-setup');
    brief.innerHTML=`
      <h2 id="cockpit-vr-title">Seated cockpit VR</h2>
      <p id="cockpit-vr-setup">Flight pauses during setup. Stay seated and face forward before entering VR.</p>
      <dl>
        <dt>Fly</dt><dd>Use your keyboard or joystick. Turn your head to look around.</dd>
        <dt>Recenter</dt><dd id="cockpit-vr-recenter"></dd>
        <dt>Exit</dt><dd>Press Esc or use the headset’s system menu.</dd>
      </dl>
      <footer>
        <button type="button" id="cockpit-vr-cancel" autofocus>Cancel</button>
        <button type="button" id="cockpit-vr-enter">Enter VR</button>
      </footer>`;
    this.recenter=brief.querySelector('#cockpit-vr-recenter')!;
    document.body.append(brief);
    brief.onkeydown=e=>e.stopPropagation();
    brief.querySelector<HTMLButtonElement>('#cockpit-vr-cancel')!.onclick=()=>brief.close();
    brief.querySelector<HTMLButtonElement>('#cockpit-vr-enter')!.onclick=()=>{
      brief.close();
      this.enter();
    };
    button.onmousedown=e=>e.preventDefault();
    button.onkeydown=e=>{
      if(e.key===' '||e.key==='Enter'){
        e.stopPropagation();
        if(e.repeat)e.preventDefault();
      }
    };
    button.onclick=()=>{
      if(this.phase==='active'){
        window.dispatchEvent(new Event('exit-cockpit-vr'));
      }else if(!button.hidden && this.phase==='idle'){
        if(this.briefed)this.enter();
        else if(!brief.open)brief.showModal();
      }
    };
    navigator.xr?.addEventListener?.('devicechange',()=>void this.detect());
  }

  private async detect(){
    const id=++this.probe;
    if(!this.enabled)return;
    let supported=false;
    try{supported=await navigator.xr?.isSessionSupported('immersive-vr')===true;}
    catch{/* Permissions policy and unavailable runtimes both keep the HUD clean. */}
    if(id!==this.probe || !this.enabled)return;
    this.supported=supported;
    this.refresh();
  }

  private refresh(){
    this.button.hidden=this.phase==='idle'&&(!this.enabled||!this.supported);
    if((this.button.hidden||this.phase!=='idle')&&this.brief.open)this.brief.close();
  }

  private enter(){
    if(this.phase!=='idle'||!this.enabled||!this.supported)return;
    this.state('starting');
    window.dispatchEvent(new Event('enter-cockpit-vr'));
  }

  available(enabled:boolean,recenterKey:string){
    if(this.key!==recenterKey || !this.recenter.textContent){
      this.key=recenterKey;
      this.recenter.textContent=recenterKey&&recenterKey!=='Unbound'
        ?'Face forward and press '+recenterKey+'.':'Assign a recenter key in Key bindings.';
    }
    if(this.enabled===enabled)return;
    this.enabled=enabled;
    if(enabled)void this.detect();
    else {
      this.supported=false;
      this.feedback.textContent='';
    }
    this.refresh();
  }

  state(status:VRState,error?:string){
    const previous=this.phase;
    if(previous===status&&!error)return;
    this.phase=status;
    if(status==='active')this.briefed=true;
    this.button.dataset.vr=status;
    this.button.disabled=status==='starting';
    this.button.textContent=status==='starting'?'Starting…':status==='active'?'Exit VR':'Enter VR';
    this.refresh();
    window.clearTimeout(this.timer);
    this.feedback.textContent=error || (previous==='active'&&status==='idle'&&this.enabled?'Exited VR':'');
    if(this.feedback.textContent)this.timer=window.setTimeout(()=>{this.feedback.textContent='';},error?6500:2200);
  }
}
