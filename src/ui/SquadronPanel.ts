import type {SquadOrder, SquadStatus} from '../game/Arena';
import {CONTROL_BINDINGS_EVENT, loadControlBindings} from '../input/ControlBindings';
import './squadron-panel.css';

const commands: [SquadOrder, string, string][] = [
  ['cover', 'Cover me', 'Intercept nearby threats'],
  ['attack', 'Attack', 'Engage ahead or nearest'],
  ['regroup', 'Regroup', 'Form up on your aircraft'],
  ['defend', 'Defend', 'Guard the zone or spawn'],
  ['auto', 'Free hunt', 'Release the squadron'],
];

/** One control strip shared with standings, so a team flight doesn't push bail
 * into the touch triggers. The flyout overlays the strip only while choosing. */
export class SquadronPanel {
  private toggle=document.createElement('button');
  private panel=document.createElement('section');
  private title=document.createElement('strong');
  private info=document.createElement('span');
  private leader=document.createElement('span');
  private notice=document.createElement('span');
  private retryAt=0;
  private clearNotice?:number;
  private controls:HTMLButtonElement[]=[];
  private blocked=new Set<string>();
  private current?:SquadStatus;
  private dirty=false;

  constructor(root:HTMLElement, issue:(order:SquadOrder)=>void){
    const standings=root.querySelector<HTMLButtonElement>('#arena-toggle')!;
    const strip=document.createElement('div');
    strip.id='squad-strip';
    standings.replaceWith(strip);
    strip.append(standings,this.toggle);
    this.toggle.id='squad-toggle';
    this.toggle.type='button';
    this.toggle.hidden=true;
    this.toggle.setAttribute('aria-expanded','false');
    this.toggle.setAttribute('aria-controls','squad-orders');
    this.toggle.onclick=e=>this.open(this.panel.hidden,e.detail===0);

    this.panel.id='squad-orders';
    this.panel.hidden=true;
    this.panel.setAttribute('aria-label','Squadron orders');
    const header=document.createElement('header');
    const close=document.createElement('button');
    close.type='button';
    close.setAttribute('aria-label','Close squadron orders');
    close.textContent='×';
    close.onclick=()=>this.open(false);
    header.append(this.title,close);
    this.leader.id='squad-leader';
    this.notice.id='squad-notice';
    this.notice.setAttribute('role','status');
    this.panel.append(header,this.info,this.leader,this.notice);
    for(const [order,label,hint] of commands){
      const button=document.createElement('button');
      button.type='button';
      button.dataset.order=order;
      const key=document.createElement('kbd'), help=document.createElement('small');
      key.textContent=String(this.controls.length+1);
      help.textContent=hint;
      button.append(key,label,help);
      button.onclick=()=>{
        if(!this.current)return;
        const now=performance.now();
        if(now<this.retryAt){
          // Keep the picker open so the pilot can retry. Never queue a stale
          // command that might overwrite a teammate's more recent order.
          this.notice.textContent='Radio busy · Try again shortly';
          window.clearTimeout(this.clearNotice);
          this.clearNotice=window.setTimeout(()=>{
            this.notice.textContent='Ready · Choose an order';
          },this.retryAt-now);
          return;
        }
        this.open(false);
        if(order==='auto' && this.current.order==='auto')return;
        this.retryAt=now+500;
        issue(order);
      };
      this.controls.push(button);
      this.panel.append(button);
    }
    root.append(this.panel);
    const bindings=()=>{
      this.blocked=new Set(Object.values(loadControlBindings().keys));
      this.controls.forEach((button,i)=>button.querySelector('kbd')!.hidden=this.blocked.has('Digit'+(i+1)));
      this.dirty=true;
    };
    bindings();
    window.addEventListener(CONTROL_BINDINGS_EVENT,bindings);
    window.addEventListener('pointerdown',e=>{
      if(!this.panel.hidden && e.target instanceof Node && !this.panel.contains(e.target) && !this.toggle.contains(e.target))this.open(false);
    },true);
    window.addEventListener('blur',()=>this.open(false));
    // Capture the numbered menu before flight controls interpret 1–3 as flaps.
    window.addEventListener('keydown',e=>{
      if(!this.current || e.repeat || e.ctrlKey || e.altKey || e.metaKey || e.isComposing || e.defaultPrevented ||
        (e.code!=='Backquote' && (this.panel.hidden || !/^(Escape|Digit[1-5])$/.test(e.code))) ||
        this.blocked.has(e.code) || e.target instanceof HTMLElement && (e.target.isContentEditable ||
        e.target.closest('input,select,textarea')) || !root.getClientRects().length || document.querySelector('dialog[open]'))return;
      const choice=!this.panel.hidden && /^Digit[1-5]$/.test(e.code)?this.controls[Number(e.code.slice(5))-1]:undefined;
      if(!choice && e.code!=='Backquote' && (this.panel.hidden || e.code!=='Escape'))return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if(choice)choice.click();
      else this.open(this.panel.hidden,true);
    },true);
    // Leave Space available to the guns once a command has been issued.
    this.toggle.addEventListener('keydown',e=>{if(e.code==='Space')e.preventDefault();});
    this.panel.addEventListener('keydown',e=>{if(e.code==='Space' || e.code==='Enter')e.stopPropagation();});
    this.panel.addEventListener('mousedown',e=>e.stopPropagation());
  }

  private open(show:boolean,keyboard=false){
    if(this.panel.hidden===!show)return;
    this.toggle.setAttribute('aria-expanded',String(show));
    this.panel.hidden=!show;
    if(show){
      this.panel.scrollTop=0;
      if(keyboard)this.controls[0].focus({preventScroll:true});
    }else{
      this.resetNotice();
      if(this.panel.contains(document.activeElement))this.toggle.focus({preventScroll:true});
    }
  }

  private resetNotice(){
    window.clearTimeout(this.clearNotice);
    this.notice.textContent='';
  }

  update(status:SquadStatus|undefined){
    if(!status){
      if(this.current){
        this.open(false);
        this.toggle.hidden=true;
        this.current=undefined;
        this.retryAt=0;
      }
      return;
    }
    if(!this.dirty && this.current===status)return;
    const other=status.leader && status.leader!=='You'?status.leader:'';
    if(other && (!this.current || this.current.leader!==other || this.current.order!==status.order ||
        this.current.target!==status.target || status.seconds>this.current.seconds)){
      this.retryAt=0;
      this.resetNotice();
    }
    this.current=status;
    this.dirty=false;
    const seconds=Math.ceil(status.seconds);
    const active=status.order!=='auto';
    const label=commands.find(([order])=>order===status.order)![1];
    this.toggle.hidden=false;
    this.toggle.classList.toggle('assigned',active);
    const action=other && status.order==='cover'?'Cover':label;
    this.toggle.textContent=active?action+' '+seconds+'s':'Orders'+(this.blocked.has('Backquote')?'':' [`]');
    const target=status.target?' · '+status.target:'';
    const from=other?'From '+other:'';
    const summary=active?'Squadron orders · '+this.toggle.textContent+target+(from?' · '+from:''):'Squadron orders';
    this.toggle.setAttribute('aria-label',summary);
    this.toggle.title=summary+(this.blocked.has('Backquote')?'':' (`)');
    if(other || status.target){
      const detail=document.createElement('small');
      detail.textContent=status.target || from;
      this.toggle.append(detail);
    }
    this.title.textContent='Squadron · '+status.count+' AI';
    this.info.textContent=active?action+target+' · '+seconds+'s':'Team orders last 30 seconds';
    this.info.title=this.info.textContent;
    this.leader.textContent=from;
    this.leader.title=from;
    for(const button of this.controls)button.setAttribute('aria-pressed',String(button.dataset.order===status.order));
  }
}
