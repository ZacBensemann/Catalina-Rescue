import type {HudSnapshot} from '../types';
import type {DeckHud} from '../game/DeckQualification';
import './deck-display.css';

const write=(node:HTMLElement,value:string)=>{
  if(node.textContent!==value)node.textContent=value;
};

const phaseLabels:Record<DeckHud['phase'],string>={
  approach:'Final',bolter:'Wave off',arrest:'Wire caught',service:'On deck',
  ready:'Ready',launch:'Launch',success:'Qualified',failed:'Deck closed',
};

/** Amber ball shows height above/below the green datum. The lower tick tracks
 * lateral displacement from deck centre. Both narrow as the wires approach. */
export class DeckDisplay {
  private root=document.createElement('section');
  private title:HTMLElement;
  private range:HTMLElement;
  private path:HTMLElement;
  private speed:HTMLElement;
  private order:HTMLElement;
  private ball:HTMLElement;
  private tick:HTMLElement;
  private wire:HTMLElement;
  private lastX=NaN;
  private lastY=NaN;

  constructor(private parent:HTMLElement){
    const root=this.root;
    root.hidden=true;
    root.id='deck-display';
    root.setAttribute('aria-label','Carrier landing guidance');
    root.innerHTML=`<div id="deck-hud">
      <div class="deck-optics" aria-hidden="true">
        <div class="deck-lens"><i id="deck-ball"></i></div>
        <div class="deck-track"><i></i></div>
      </div>
      <div class="deck-catch" aria-hidden="true"><small>Wire</small><b></b></div>
      <div class="deck-info">
        <header id="deck-status"><strong></strong><span></span></header>
        <div id="deck-path"></div>
        <div id="deck-speed"></div>
      </div>
      <div id="deck-order" role="status"></div>
    </div>`;
    const q=(s:string)=>root.querySelector<HTMLElement>(s)!;
    this.title=q('#deck-status strong');
    this.range=q('#deck-status span');
    this.path=q('#deck-path');
    this.speed=q('#deck-speed');
    this.order=q('#deck-order');
    this.ball=q('#deck-ball');
    this.tick=q('.deck-track i');
    this.wire=q('.deck-catch b');
    parent.append(root);
  }

  update(snap?:HudSnapshot){
    const d=snap?.deckFlight;
    if(!d||!snap||snap.missionState!=='playing'||d.phase==='success'||d.phase==='failed'){
      if(!this.root.hidden){
        this.root.hidden=true;
        this.parent.classList.remove('deck-flight');
      }
      return;
    }
    if(this.root.hidden){
      this.parent.classList.add('deck-flight');
      this.root.hidden=false;
    }
    const final=d.phase==='approach',bolter=d.phase==='bolter';
    if(this.root.dataset.phase!==d.phase)this.root.dataset.phase=d.phase;
    const title=phaseLabels[d.phase];
    write(this.title,final||bolter?title+' · '+d.attempt:title);
    let order=d.hint;
    const kt=Math.round(d.speed)+' kt';
    const sink=Math.abs(d.sink).toFixed(1);
    const bank=Math.round(Math.abs(d.bank))+'°';
    const unsafe=d.speed<78||d.speed>125||Math.abs(d.bank)>9||d.sink>5.5;
    this.root.classList.toggle('deck-warning',bolter||(final&&(unsafe||/GEAR DOWN|WAVE OFF/i.test(order))));
    if(final){
      const range=Math.max(0,d.distance);
      const band=Math.max(1.5,range*.009);
      const altitude=Math.abs(d.glide)<=band?'On slope':(d.glide>0?'High ':'Low ')+Math.round(Math.abs(d.glide))+' m';
      const correction=Math.abs(d.line)<1?'Centred':(d.line>0?'← Left ':'→ Right ')+Math.round(Math.abs(d.line))+' m';
      write(this.range,range>1000?(range/1000).toFixed(1)+' km':Math.round(range)+' m');
      write(this.path,altitude+' · '+correction);
      write(this.speed,kt+' / 100 · '+(d.sink>=0?'↓ ':'↑ ')+sink+' m/s · '+bank);
      const y=Math.round(40*Math.max(-1,Math.min(1,d.glide/(4*band))));
      const x=Math.round(45*Math.max(-1,Math.min(1,d.line/Math.max(10,range*.04))));
      if(this.lastY!==y){this.lastY=y;this.ball.style.top=(50-y)+'%';}
      if(this.lastX!==x){this.lastX=x;this.tick.style.left=(50+x)+'%';}
      if(d.sink>5.5&&order.startsWith('LOW'))order='Sink rate · Add power';
      if(order==='ON GLIDE'){
        if(d.speed<90)order='Add power · Aim for 100 kt';
        else if(d.speed>110)order='Ease power · Aim for 100 kt';
        else if(Math.abs(d.line)>3)order='Correct '+(d.line>0?'left':'right')+' · Line up';
        else order='Hold course · Aim for wire 2';
      }
    }else{
      write(this.wire,d.wire?String(d.wire):'–');
      const altitude=Math.round(snap.altitudeMeters)+' m';
      const power=Math.round(snap.throttlePct)+'% power';
      const climbing=bolter||d.phase==='launch';
      write(this.range,climbing?altitude:d.phase==='service'?Math.ceil(d.seconds)+' s':kt);
      write(this.path,climbing?kt+' · '+power:d.phase==='arrest'?'Arresting · '+power:
        d.phase==='ready'?'Catapult · '+power:'Hold idle · Tow to rail');
      write(this.speed,climbing?'↑ 55 m · '+bank+' bank':'Pass '+d.attempt+' · '+Math.round(d.score)+' pts');
      if(bolter&&order.includes('FULL POWER'))order='Missed wire · Full power';
    }
    write(this.order,order);
  }

  dispose(){
    this.parent.classList.remove('deck-flight');
    this.root.remove();
  }
}
