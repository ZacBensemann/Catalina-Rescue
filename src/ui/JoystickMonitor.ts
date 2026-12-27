import {identifyController,sampleBravoLevers,sampleFlightStick,sampleRudderPedals,type ControllerProfile} from '../input/ControllerDrivers';
import './joystick-monitor.css';
import {buttonLabel} from '../input/ActionLabels.ts';

const signed=(n:number)=>(n>=.005?'+':'')+(Math.abs(n)<.005?0:n).toFixed(2);
const clamp=(n:number)=>Math.max(-1,Math.min(1,n));
const percent=(n:number)=>Math.round(100*n)+'%';
function write(el:HTMLElement,text:string){
  if(el.textContent!==text)el.textContent=text;
}

/** Raw device check, independent of flight sensitivity, trim and assist.
 * The parent owns polling, capture and selection. Reuse DOM during polling. */
export class JoystickMonitor {
  private panel=document.createElement('section');
  private dot:HTMLElement;
  private title:HTMLElement;
  private xy:HTMLElement;
  private throttle:HTMLElement;
  private rudder:HTMLElement;
  private held:HTMLElement;
  private axes:{bar:HTMLElement,value:HTMLElement,last:number}[]=[];
  private lights:HTMLElement[]=[];
  private profile?:ControllerProfile;
  private device='';

  constructor(root:HTMLElement){
    const panel=this.panel;
    panel.className='joystick-monitor';
    panel.hidden=true;
    panel.setAttribute('aria-label','Live controller inputs');
    panel.innerHTML=`
      <div class="jm-readout">
        <div class="jm-stick" aria-hidden="true"><i class="jm-dot"></i></div>
        <div class="jm-values">
          <strong></strong>
          <span class="jm-xy"></span>
          <span class="jm-rudder"></span>
          <span class="jm-throttle"></span>
        </div>
      </div>
      <div class="jm-signals">
        <div class="jm-axes" aria-label="Raw axes"></div>
        <div class="jm-buttons" aria-label="Buttons"></div>
        <span class="jm-held"></span>
      </div>`;
    this.dot=panel.querySelector<HTMLElement>('.jm-dot')!;
    this.title=panel.querySelector('strong')!;
    this.xy=panel.querySelector<HTMLElement>('.jm-xy')!;
    this.throttle=panel.querySelector<HTMLElement>('.jm-throttle')!;
    this.rudder=panel.querySelector<HTMLElement>('.jm-rudder')!;
    this.held=panel.querySelector<HTMLElement>('.jm-held')!;
    root.append(panel);
  }

  private configure(pad:Gamepad){
    this.profile=identifyController(pad);
    this.device=pad.id;
    const axes=this.panel.querySelector('.jm-axes')!,buttons=this.panel.querySelector('.jm-buttons')!;
    axes.replaceChildren();
    buttons.replaceChildren();
    this.axes=Array.from(pad.axes,(_,i)=>{
      const line=document.createElement('div');
      line.dataset.axis=String(i);
      line.innerHTML='Axis '+i+'<span><i></i></span><output></output>';
      axes.append(line);
      return {bar:line.querySelector('i')!,value:line.querySelector('output')!,last:NaN};
    });
    this.lights=Array.from(pad.buttons,(_,i)=>{
      const lamp=document.createElement('span');
      lamp.dataset.button=String(i);
      lamp.title=buttonLabel(pad,i);
      lamp.textContent=lamp.title.replace(/^Btn /,'');
      buttons.append(lamp);
      return lamp;
    });
  }

  update(pad:Gamepad|undefined){
    if(!pad || !pad.connected){
      if(!this.panel.hidden)this.panel.hidden=true;
      return;
    }
    if(this.panel.hidden)this.panel.hidden=false;
    if(!this.profile || this.device!==pad.id || this.axes.length!==pad.axes.length ||
        this.lights.length!==pad.buttons.length)this.configure(pad);
    const profile=this.profile!,role=profile.role;
    const xy=role!=='pedals' && role!=='throttle' && pad.axes.length>=2;
    const x=xy?clamp(pad.axes[0]):0,y=xy?clamp(pad.axes[1]):0;
    const neutral=Math.max(Math.abs(x),Math.abs(y))<=.06;
    const left=percent(.5+x*.45),top=percent(.5+y*.45);
    if(this.dot.style.left!==left)this.dot.style.left=left;
    if(this.dot.style.top!==top)this.dot.style.top=top;
    this.panel.classList.toggle('jm-no-stick',!xy);
    this.panel.classList.toggle('jm-neutral',neutral);
    write(this.title,xy?(neutral?'Stick neutral':'Stick deflected'):'Device input');
    write(this.xy,xy?'X '+signed(x)+'   Y '+signed(y):'');
    const stick=role==='stick'?sampleFlightStick(pad,profile):null;
    const yaw=role==='pedals'?sampleRudderPedals(pad,profile).rudder:
      role==='gamepad'?pad.axes[2]:stick?.yaw;
    write(this.rudder,yaw===undefined?'':'Rudder '+signed(yaw));
    let throttle='';
    if(role==='gamepad' && pad.buttons.length>7){
      throttle=buttonLabel(pad,6)+' '+percent(pad.buttons[6].value)+'   '+buttonLabel(pad,7)+' '+percent(pad.buttons[7].value);
    }else if(profile.id==='honeycomb_bravo'){
      const {lever2,lever3}=sampleBravoLevers(pad);
      throttle='Power '+[lever2,lever3].map(v=>v===null?'—':percent(v)).join(' / ');
    }else if(role==='throttle' && pad.axes.length){
      throttle='Throttle '+percent((1-clamp(pad.axes[2]??pad.axes[0]))/2);
    }else if(stick?.throttle!=null)throttle='Throttle '+percent(stick.throttle);
    write(this.throttle,throttle);

    for(let i=0;i<this.axes.length;i++){
      const axis=this.axes[i],raw=pad.axes[i];
      if(axis.last===raw)continue;
      axis.last=raw;
      const n=clamp(raw);
      axis.bar.style.left=percent(.5+Math.min(0,n)*.5);
      axis.bar.style.width=percent(Math.abs(n)*.5);
      write(axis.value,signed(raw));
    }
    let held='';
    for(let i=0;i<this.lights.length;i++){
      const b=pad.buttons[i];
      this.lights[i].classList.toggle('pressed',b.pressed);
      if(b.pressed || b.value>.02)held+=(held?' · ':'')+this.lights[i].title+' ('+percent(b.value)+')';
    }
    write(this.held,held?'Buttons  '+held:'No buttons pressed');
  }
}
