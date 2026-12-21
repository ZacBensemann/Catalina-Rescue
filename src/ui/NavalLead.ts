import {viewport} from './Viewport';
import './naval-lead.css';

export type NavalCue = {
  id:string;
  x:number; y:number;
  fromX:number; fromY:number;
  seconds:number;
  miss:number;
};

function element<K extends keyof SVGElementTagNameMap>(name:K, cls:string){
  const el=document.createElementNS('http://www.w3.org/2000/svg',name);
  el.setAttribute('class',cls);
  return el;
}

function marker(){
  const group=element('g','naval-cue');
  const vector=element('path','naval-vector');
  const arrow=element('path','naval-arrow');
  const diamond=element('path','naval-diamond');
  // Leave the lower tip open for the DROP legend on the impact cross.
  diamond.setAttribute('d','M -8 9 L -17 0 0 -17 17 0 8 9');
  group.append(vector,arrow,diamond);
  return {group,vector,arrow};
}

/** Projected ship motion during the fall. The diamond follows the ship,
 * independent of the pilot's existing projected bomb impact cross. */
export class NavalLead {
  private readonly layer=element('svg','naval-lead');
  private readonly marks=[marker(),marker(),marker()];
  private readonly time=element('text','naval-time');
  private readonly sight:HTMLElement|null;
  private width=viewport.width;
  private height=viewport.height;

  constructor(root:HTMLElement){
    this.sight=root.querySelector('#bomb-sight');
    this.layer.id='naval-lead';
    this.layer.setAttribute('aria-hidden','true');
    this.layer.setAttribute('hidden','');
    for(const {group} of this.marks)this.layer.append(group);
    // Keep the cross, aircraft targets and HUD controls above the prediction.
    if(this.sight)this.sight.before(this.layer);
    else root.prepend(this.layer);
    // HUD size can differ from the browser viewport when pilots scale the HUD.
    // Track it outside the flight loop to avoid synchronous layout reads.
    new ResizeObserver(([entry])=>{
      if(entry.contentRect.width && entry.contentRect.height){
        this.width=entry.contentRect.width;
        this.height=entry.contentRect.height;
      }
    }).observe(root);
  }

  update(cues:readonly NavalCue[]|undefined,reload:number){
    if(!cues?.length){
      if(!this.layer.hasAttribute('hidden'))this.layer.setAttribute('hidden','');
      return;
    }
    let shown=0, best=-1, miss=Infinity, labelX=0, labelY=0, fall=0;
    const w=this.width, h=this.height;
    for(const cue of cues){
      const x=cue.x*w, y=cue.y*h;
      if(!(x>=19 && x<=w-19 && y>=19 && y<=h-19 &&
        Number.isFinite(cue.miss) && Number.isFinite(cue.seconds) && cue.seconds>=0))continue;
      const {group,vector,arrow}=this.marks[shown];
      if(group.dataset.id!==cue.id)group.dataset.id=cue.id;
      group.setAttribute('transform',`translate(${x} ${y})`);
      group.classList.toggle('is-ready',reload<=0 && cue.miss<24);
      // Don't draw through the open centre, even for foreshortened tracks.
      const dx=cue.fromX*w-x, dy=cue.fromY*h-y;
      const distance=Math.hypot(dx,dy);
      const visible=Number.isFinite(distance) && distance>36;
      group.classList.toggle('has-vector',visible);
      if(visible){
        const ux=dx/distance, uy=dy/distance;
        const end=17/(Math.abs(ux)+Math.abs(uy))+2;
        const length=Math.min(distance-8,Math.hypot(w,h));
        vector.setAttribute('d',`M${ux*length} ${uy*length} L${ux*(end+5)} ${uy*(end+5)}`);
        const ax=ux*(end+7), ay=uy*(end+7);
        arrow.setAttribute('d',`M${ax-uy*3} ${ay+ux*3} L${ux*end} ${uy*end} ${ax+uy*3} ${ay-ux*3}`);
      }
      if(cue.miss<miss){
        best=shown;
        miss=cue.miss;
        labelX=x;
        labelY=y;
        fall=cue.seconds;
      }
      if(++shown===this.marks.length)break;
    }
    this.layer.toggleAttribute('hidden',shown===0);
    for(let i=shown;i<this.marks.length;i++){
      const {group}=this.marks[i];
      if(group.hasAttribute('data-id')){
        group.removeAttribute('data-id');
        group.classList.remove('is-ready','has-vector');
      }
    }
    if(best<0)return;
    const winner=this.marks[best].group;
    if(this.time.parentNode!==winner)winner.append(this.time);
    // Place timing on the side away from the cross, unless close to an edge.
    const impact=this.sight && !this.sight.hidden ? parseFloat(this.sight.style.left)*w/100 : NaN;
    const left=labelX>w-102 || (labelX>102 && impact>labelX);
    this.time.setAttribute('text-anchor',left?'end':'start');
    this.time.setAttribute('x',left?'-23':'23');
    this.time.setAttribute('y',labelY<35?'16':'-6');
    const label='FALL '+fall.toFixed(1)+'s';
    if(this.time.textContent!==label)this.time.textContent=label;
  }
}
