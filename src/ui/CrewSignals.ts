import './crew-signals.css';

export interface CrewSignalsFrame {
  radio?:{id:number,speaker:string,text:string,priority:string};
  marks:{role:string,label:string,x:number,y:number,distance:number,life:number}[];
}

function write(node:HTMLElement,value:string){
  if(node.textContent!==value)node.textContent=value;
}

function marker(parent:HTMLElement){
  const el=document.createElement('div');
  el.className='crew-mark';
  el.hidden=true;
  const tag=document.createElement('div');
  const role=document.createElement('b'),label=document.createElement('span'),range=document.createElement('span');
  tag.append(role,label,range);
  el.append(tag);
  parent.append(el);
  return {el,tag,role,label,range,x:0,y:0};
}

export class CrewSignals {
  private readonly root=document.createElement('div');
  private readonly radio=document.createElement('div');
  private readonly speaker=document.createElement('strong');
  private readonly message=document.createElement('span');
  private readonly pool:ReturnType<typeof marker>[];
  private width=window.innerWidth;
  private height=window.innerHeight;

  constructor(parent:HTMLElement){
    this.root.id='crew-signals';
    this.root.hidden=true;
    this.pool=Array.from({length:3},()=>marker(this.root));
    this.radio.id='crew-radio';
    this.radio.hidden=true;
    this.radio.setAttribute('role','status');
    this.radio.setAttribute('aria-atomic','true');
    this.speaker.id='crew-speaker';
    this.message.id='crew-message';
    this.radio.append(this.speaker,this.message);
    this.root.append(this.radio);
    parent.append(this.root);
    // HUD zoom changes the local pixel grid. Avoid synchronous layout reads
    // in the render loop as the tracked aircraft move across the windshield.
    new ResizeObserver(([entry])=>{
      if(entry.contentRect.width && entry.contentRect.height){
        this.width=entry.contentRect.width;
        this.height=entry.contentRect.height;
      }
    }).observe(parent);
  }

  update(frame?:CrewSignalsFrame){
    const call=frame?.radio;
    const count=Math.min(this.pool.length,frame?.marks.length??0);
    const hidden=!call && !count;
    if(hidden && this.root.hidden)return;
    if(this.root.hidden!==hidden)this.root.hidden=hidden;
    if(this.radio.hidden===!!call)this.radio.hidden=!call;
    if(call){
      if(this.radio.dataset.priority!==call.priority)this.radio.dataset.priority=call.priority;
      write(this.speaker,call.speaker);
      write(this.message,call.text);
    }
    const w=this.width,h=this.height;
    const compact=w<=900 || h<=540;
    const width=compact?138:168;
    const gap=compact?26:30;
    for(let i=0;i<this.pool.length;i++){
      const m=this.pool[i],p=i<count?frame!.marks[i]:undefined;
      if(!p){
        if(!m.el.hidden){
          m.el.hidden=true;
          delete m.el.dataset.role;
        }
        continue;
      }
      if(m.el.hidden)m.el.hidden=false;
      const role=p.role.toLowerCase();
      if(m.el.dataset.role!==role)m.el.dataset.role=role;
      write(m.role,role);
      write(m.label,p.label);
      write(m.range,p.distance<1000?Math.round(p.distance)+' m':(p.distance/1000).toFixed(1)+' km');
      const x=Math.round(p.x*w),y=Math.round(p.y*h);
      m.el.style.transform='translate('+x+'px,'+y+'px)';
      m.el.style.opacity=String(Math.min(1,Math.max(0,p.life*5)));

      // Keep the diamond on the sight line. Move the caption, never the
      // projected target, when multiple spotters tag a single contact.
      const left=x+width+18>w || x>w*.66;
      m.x=Math.max(5,Math.min(w-width-5,left?x-width-14:x+14));
      const nearRadio=call && (compact || m.x+width>w-380);
      const top=nearRadio?(w<600?155:compact?135:157):compact?54:82;
      const bottom=h-(compact?74:100);
      const ideal=Math.max(top,Math.min(bottom,y));
      m.y=ideal;
      for(let step=0;step<=4;step++){
        const row=ideal+(step%2?-1:1)*Math.ceil(step/2)*gap;
        if(row<top || row>bottom)continue;
        let blocked=false;
        for(let j=0;j<i;j++){
          const other=this.pool[j];
          if(Math.abs(m.x-other.x)<width+4 && Math.abs(row-other.y)<gap)blocked=true;
        }
        if(!blocked){m.y=row;break;}
      }
      m.tag.style.transform='translate('+(m.x-x)+'px,calc('+(m.y-y)+'px - 50%))';
    }
  }
}
