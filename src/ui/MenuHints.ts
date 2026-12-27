import './menu-hints.css';
import {buttonLabel} from '../input/ActionLabels.ts';
import {pads} from '../input/Devices.ts';

/** A fixed overlay so entering edit mode never moves the focused control. */
export class MenuHints {
  private readonly hint=document.createElement('div');
  private root?:HTMLElement;
  private frame=0;

  constructor(){
    this.hint.id='menu-hints';
    this.hint.setAttribute('role','status');
    this.hint.setAttribute('aria-atomic','true');
  }

  show(root:HTMLElement,kind:'pad'|'stick',editing:boolean,device?:number):void {
    if(!this.root){
      window.addEventListener('resize',this.queue);
      document.addEventListener('scroll',this.queue,true);
    }
    this.root=root;
    const html=document.documentElement;
    html.dataset.menuInput=kind;
    html.toggleAttribute('data-menu-editing',editing);
    const host=root.closest('dialog')??document.body;
    if(this.hint.parentNode!==host)host.append(this.hint);
    const editable=document.activeElement?.matches('select,input[type=range],input[type=number]');
    // MenuPad always samples physical buttons 0/1, regardless of the
    // pilot's flight bindings. Use the pad which produced this menu event.
    const pad=device===undefined?undefined:pads()[device];
    const button=(index:number)=>pad?.connected?buttonLabel(pad,index)
      :kind==='pad'?['A','B'][index]:['Trigger','Button 2'][index];
    const actions=[
      [editing?'← →':kind==='pad'?'D-pad':'Stick',editing?'Change':'Move'],
      [button(0),editing?'Done':editable?'Edit':'Select'],
      [button(1),editing?'Cancel':'Back'],
    ];
    const content=actions.map(([key,label])=>`<span><kbd>${key}</kbd> ${label}</span>`).join('');
    if(this.hint.innerHTML!==content)this.hint.innerHTML=content;
    this.queue();
  }

  hide():void {
    if(!this.root)return;
    this.root=undefined;
    window.removeEventListener('resize',this.queue);
    document.removeEventListener('scroll',this.queue,true);
    cancelAnimationFrame(this.frame);
    this.frame=0;
    this.hint.remove();
    delete document.documentElement.dataset.menuInput;
    document.documentElement.removeAttribute('data-menu-editing');
  }

  private queue=()=>{
    if(!this.frame)this.frame=requestAnimationFrame(()=>{
      this.frame=0;
      this.place();
    });
  };

  private place(){
    const root=this.root;
    if(!root?.isConnected || !this.hint.isConnected){this.hide();return;}
    // Prefer the lower edge, then the upper edge or free space beside a
    // dialog. Never cover a target, even on short landscape phone screens.
    const scope=root.id==='lobby-root'?document.body:root;
    const controls=scope.querySelectorAll('button,input,select,textarea,summary,[tabindex],a[href],h1,h2,.dispatch-footer,.squadron,#link-pad');
    const bounds=Array.from(controls,el=>el.getBoundingClientRect()).filter(rect=>
      rect.width>0 && rect.height>0 && rect.height<innerHeight*.8);
    const focus=document.activeElement;
    if(focus && focus!==document.body && focus!==root)bounds.push(focus.getBoundingClientRect());
    const {width,height}=this.hint.getBoundingClientRect();
    const right=innerWidth-width-10, bottom=innerHeight-height-8;
    for(const y of [bottom,8,bottom*.25,bottom*.75]){
      for(const x of [(innerWidth-width)/2,right,10]){
        if(x<4 || x+width>innerWidth-4 || y<4)continue;
        if(bounds.some(r=>r.left<x+width+6 && r.right>x-6 && r.top<y+height+6 && r.bottom>y-6))continue;
        this.hint.style.transform=`translate(${Math.round(x)}px,${Math.round(y)}px)`;
        this.hint.style.visibility='visible';
        return;
      }
    }
    this.hint.style.visibility='hidden';
  }
}
