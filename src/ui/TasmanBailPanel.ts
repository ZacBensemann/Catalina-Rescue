import './tasman-bail.css';

export class TasmanBailPanel {
  private readonly root=document.createElement('section');
  private readonly button:HTMLButtonElement;
  private readonly shortcut:HTMLElement;
  private readonly height:HTMLElement;
  private readonly timer:HTMLElement;
  private readonly held=new Map<number,number>();
  private readonly release=()=>this.held.clear();

  constructor(onBail:()=>void){
    const root=this.root;
    root.id='tasman-bail-panel';
    root.hidden=true;
    root.setAttribute('aria-label','Tasman bailout');
    root.innerHTML=`
      <button type="button" id="tasman-bail" disabled>Bail out<kbd></kbd></button>
      <span class="bail-guide">Over water · 40–400 m ASL<br>Within 1 km of start</span>
      <button type="button" id="tasman-bail-left" aria-label="Steer left">◀</button>
      <div class="bail-canopy">
        <strong>Parachute · <span id="tasman-bail-height"></span></strong>
        <span role="timer"></span> · Roll to steer
      </div>
      <button type="button" id="tasman-bail-right" aria-label="Steer right">▶</button>`;
    this.button=root.querySelector('#tasman-bail')!;
    this.shortcut=root.querySelector('kbd')!;
    this.height=root.querySelector('#tasman-bail-height')!;
    this.timer=root.querySelector('[role=timer]')!;
    root.onpointerdown=e=>e.stopPropagation();
    root.onmousedown=e=>e.stopPropagation();
    this.button.onclick=()=>{
      if(root.dataset.phase==='ready')onBail();
    };
    this.button.onkeydown=e=>{
      if(e.key==='Enter'||e.code==='Space'){
        e.stopPropagation();
        if(e.repeat)e.preventDefault();
      }
    };
    this.steer('left',-1);
    this.steer('right',1);
    window.addEventListener('blur',this.release);
    document.addEventListener('visibilitychange',this.release);
    document.body.append(root);
  }

  private steer(side:string,direction:number){
    const button=this.root.querySelector<HTMLButtonElement>('#tasman-bail-'+side)!;
    button.onpointerdown=e=>{
      if(e.button!==0)return;
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      this.held.set(e.pointerId,direction);
    };
    button.onpointerup=button.onpointercancel=button.onlostpointercapture=
      (e:PointerEvent)=>{this.held.delete(e.pointerId);};
    button.onkeydown=e=>{
      if(e.key==='Enter'||e.code==='Space'){
        e.preventDefault();
        e.stopPropagation();
        this.held.set(-1,direction);
      }
    };
    button.onkeyup=button.onblur=()=>{this.held.delete(-1);};
  }

  get turn():number {
    if(!this.held.size)return 0;
    if(document.querySelector('#lobby-root:not(.hidden)'))this.release();
    let turn=0;
    for(const direction of this.held.values())turn+=direction;
    return Math.sign(turn);
  }

  update(altitude:number,ready:boolean,descending:boolean,key:string){
    const phase=descending?'descending':ready?'ready':'blocked';
    if(this.root.dataset.phase!==phase){
      this.release();
      this.root.dataset.phase=phase;
      this.button.disabled=phase!=='ready';
      this.root.hidden=false;
    }
    if(!descending){
      if(this.shortcut.textContent!==key)this.shortcut.textContent=key;
      return;
    }
    const metres=Math.max(0,altitude);
    const height=Math.ceil(metres)+' m';
    const timer='Splashdown ~'+Math.ceil(metres/5.2)+' s';
    if(this.height.textContent!==height)this.height.textContent=height;
    if(this.timer.textContent!==timer)this.timer.textContent=timer;
  }

  dispose(){
    this.release();
    window.removeEventListener('blur',this.release);
    document.removeEventListener('visibilitychange',this.release);
    this.root.remove();
  }
}
