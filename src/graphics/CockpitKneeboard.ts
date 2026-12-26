import {BoxGeometry,CanvasTexture,Mesh,MeshBasicMaterial,SRGBColorSpace} from 'three';
import type {HudSnapshot} from '../types';
import {pacificMaps} from '../world/PacificMaps.ts';

const ivory='#fff3cc',gold='#ffc766',mint='#96ead1',ink='#10232a';
const compass=(n:number)=>String((Math.round(n)%360+360)%360).padStart(3,'0')+'°';
const distance=(m:number)=>m<1000?Math.round(m)+' m':(m/1000).toFixed(1)+' km';

function order(s:HudSnapshot){
  if(s.missionState!=='playing')return s.missionState==='victory'?'Mission complete':s.impactReason||'Flight ended';
  if(s.launchHint)return s.launchHint;
  if(s.deckFlight)return s.deckFlight.hint;
  if(s.breakwater)return s.breakwater.order;
  if(s.natureFlight)return s.natureFlight.objective;
  if(s.wildfire){
    const f=s.wildfire;
    return f.warning || f.notice || Math.round(f.litres)+' L  /  '+f.burning+' fires';
  }
  if(s.volcano)return s.volcano.name+'  /  '+s.volcano.hint+'  /  '+distance(s.volcano.distance);
  if(s.gate)return 'Gate '+s.gate.number+'  /  '+compass(s.gate.bearing)+'  /  '+distance(s.gate.distance);
  if(s.airfield)return s.airfield.hint || 'Tasman  /  '+s.airfield.model;
  if(s.arena)return s.arena.view || s.arena.zone?.status || s.arena.kills+' kills  /  '+s.arena.deaths+' losses';
  if(s.director)return s.director.notice || s.director.hint;
  const next=s.objectives.find(o=>!o.completed && (o.type==='extract')===s.extractionReady);
  if(next)return next.label+'  /  '+compass(next.bearingDeg)+'  /  '+distance(next.distance);
  return s.sortie==='dogfight'?s.enemiesDestroyed+' of '+s.totalEnemies+' destroyed':'Free flight';
}

function alert(s:HudSnapshot,previous:string){
  if(s.missionState!=='playing' || s.arena?.waitingForRespawn || s.arena?.winner)return '';
  if(!s.isOnWater && !s.airfield?.grounded){
    const ease=s.aoaDeg<0?'Ease push':'Ease pull';
    if(s.isStalling)return 'STALL  /  '+ease;
    if(s.limitingPitch)return 'Pitch limit  /  '+ease;
    if((s.stallRatio??0)>=(previous.includes('Ease')?.76:.82))return 'Near stall  /  '+ease;
  }
  if(s.arena?.traffic)return 'Traffic  /  Avoid collision';
  if(s.arena?.fire)return 'Engine fire';
  if(s.arena?.engineWarning)return s.arena.engineWarning;
  if(s.hullRatio<.25)return 'Hull critical';
  if((s.icing??0)>.25)return 'Icing  /  Leave cloud';
  return '';
}

/** World-space, metre scale. Origin on the printed face, +Z toward the
 * reader and +Y up. A single opaque draw with ordinary cockpit occlusion. */
export class CockpitKneeboard {
  readonly mesh:Mesh<BoxGeometry,MeshBasicMaterial>;
  private readonly ctx:CanvasRenderingContext2D;
  private readonly texture:CanvasTexture;
  private next=0;
  private warning='';
  private signature='';

  constructor(){
    const canvas=document.createElement('canvas');
    canvas.width=640;
    canvas.height=400;
    this.ctx=canvas.getContext('2d',{alpha:false})!;
    this.texture=new CanvasTexture(canvas);
    this.texture.colorSpace=SRGBColorSpace;
    this.texture.anisotropy=4;
    const g=new BoxGeometry(.32,.2,.01).translate(0,0,-.005);
    // All exposed edges sample the dark frame instead of repeating the face.
    const {normal,uv}=g.attributes;
    for(let i=0;i<normal.count;i++)if(normal.getZ(i)<.99)uv.setXY(i,.005,.005);
    this.mesh=new Mesh(g,new MeshBasicMaterial({map:this.texture,toneMapped:false,fog:false}));
    this.mesh.name='Pilot kneeboard';
    this.mesh.visible=false;
  }

  update(s:HudSnapshot,recenterKey:string){
    const now=performance.now(),warning=alert(s,this.warning);
    // Warnings bypass the normal 6 Hz instrument refresh.
    if(now<this.next && warning===this.warning)return;
    this.warning=warning;
    this.next=now+1000/6;
    const speed=Math.round(s.speedKnots),alt=Math.max(0,Math.round(s.altitudeMeters));
    const hdg=compass(s.headingDeg),power=Math.round(s.throttlePct),rate=Math.round(s.verticalSpeedMs);
    const area=s.airfield?'Tasman':s.pacificMap?pacificMaps[s.pacificMap].name:'Pacific';
    const info=order(s);
    const signature=[speed,alt,hdg,power,rate,warning,area,info,recenterKey].join('|');
    if(this.signature===signature)return;
    this.signature=signature;
    const c=this.ctx;
    const rect=(x:number,y:number,w:number,h:number,color:string)=>{
      c.fillStyle=color;
      c.fillRect(x,y,w,h);
    };
    const label=(value:string,x:number,y:number,size:number,color:string,width:number)=>{
      c.font='bold '+size+'px "Segoe UI", sans-serif';
      c.fillStyle=color;
      c.fillText(value,x,y,width);
    };
    rect(0,0,640,400,'#252d2d');
    rect(6,6,628,388,'#8c8873');
    rect(9,9,622,382,ink);
    rect(14,14,612,50,warning?'#862e1b':'#284048');
    for(const x of [32,608]){
      c.fillStyle='#b4b49e';
      c.beginPath();c.arc(x,39,8,0,Math.PI*2);c.fill();
      rect(x-6,38,12,3,'#444438');
    }
    c.textBaseline='middle';
    c.textAlign='center';
    label((warning||area).toUpperCase(),320,39,32,warning?'#fff8e4':gold,534);
    for(const [x,title,value] of [[118,'SPEED  KT',speed],[320,'ALT  M',alt],[522,'HDG',hdg]] as const){
      label(title,x,93,26,mint,180);
      label(String(value),x,148,65,ivory,188);
    }
    for(const x of [218,420])rect(x,79,2,99,'#4a6464');
    rect(28,191,584,2,'#4a6464');
    label('THROTTLE',103,224,25,mint,141);
    label(power+'%',235,224,42,ivory,112);
    label('V/S  M/S',395,224,25,mint,125);
    label((rate>0?'+':'')+rate,546,224,42,ivory,124);
    rect(36,255,256,8,'#445757');
    rect(36,255,256*Math.min(1,Math.max(0,power/100)),8,gold);
    rect(340,255,260,8,'#445757');
    const climb=Math.max(-130,Math.min(130,rate*6));
    rect(470,255,climb,8,rate<0?gold:mint);
    rect(468,251,4,16,ivory);
    rect(14,279,612,56,'#243c43');
    // Long mission instructions should not be squeezed into illegible type.
    const middle=Math.floor(info.length/2);
    const cut=info.length>41?info.lastIndexOf(' ',middle+5):-1;
    if(cut>0){
      label(info.slice(0,cut),320,293,24,ivory,582);
      label(info.slice(cut+1),320,319,24,ivory,582);
    }else label(info,320,306,29,ivory,582);
    label(recenterKey+'  RECENTER',170,361,24,gold,278);
    label('ESC  EXIT VR',474,361,24,gold,258);
    this.texture.needsUpdate=true;
    this.mesh.visible=true;
  }

  dispose(){
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
