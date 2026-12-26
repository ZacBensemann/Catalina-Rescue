import type {Difficulty} from '../types';
import {pacificMaps,type PacificMap} from '../world/PacificMaps.ts';

type Point={x:number,y:number,z:number};
type Ground=(x:number,z:number)=>number;
type Plane={position:Point,velocity:Point,onWater:boolean,drop:boolean,windX:number,windZ:number};
export type FireCell=Point & {heat:number,wet:number};
export type FireDrop={from:Point,to:Point,seconds:number,elapsed:number,litres:number,id:number};
export type FireSync={state:number[],drops:FireDrop[]};
export type FireHud=Point & {
  phase:'playing'|'success'|'failed';
  cells:FireCell[];
  village:Point;
  integrity:number;
  radius:number;
  drops:FireDrop[];
  windX:number;
  windZ:number;
  seconds:number;
  score:number;
  litres:number;
  capacity:number;
  scooping:boolean;
  aim:Point;
  onTarget:boolean;
  ready:boolean;
  warning:string;
  burning:number;
  contained:number;
  notice:string;
  villageName:string;
  distance:number;
};

// Surveyed coastal strips. The first two numbers choose a shore and its
// outward bearing, the third locates the village as a fraction of island radius.
// Both ends of each drop run open to sea. Elevations come from the collision mesh.
const strips:Record<PacificMap,[number,number,number,number,string][]>={
  lagoon:[[5,18,.91,24,'Pandan Beach'],[4,192,.93,25,'Cape Mercy'],[3,51,.93,24,'Sunset Point']],
  spires:[[4,114,.93,25,'Bayview'],[5,222,.91,31,'Windward'],[6,120,.93,33,'Cliff Harbour']],
  reach:[[4,24,.93,60,'East Landing'],[5,150,.93,59,'Gull Bay'],[2,171,.93,60,'Windbreak']],
  coral:[[1,192,.89,25,'Palm Beach'],[4,0,.63,24,'Pearl Bank'],[3,42,.85,28,'Shell Bay']],
  fjord:[[4,195,.93,60,'Icefall'],[5,247,.93,60,'South Sound'],[0,195,.93,60,'Seal Cove']],
  rift:[[5,240,.93,60,'Old Ferry'],[0,264,.93,60,'Mill Creek'],[3,121,.93,60,'Anchor Bay']],
};
const rules={
  cadet:{seconds:420,spread:49,damage:.004},
  veteran:{seconds:330,spread:36,damage:.006},
  ace:{seconds:275,spread:26,damage:.008},
};
const capacity=2000;
const effectiveHeight=225;
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const copy=(p:Point)=>({x:p.x,y:p.y,z:p.z});
const clamp=(v:number)=>Math.min(1,Math.max(0,v));
const validPoint=(p:Point)=>p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)
  && Math.abs(p.x)<50000 && Math.abs(p.z)<50000 && p.y>=0 && p.y<12000;

/** One fire grid per incident. The lead simulates the village and fire while
 * each plane carries its own tank, computes its own sight and flies its own run. */
export class FireMission {
  readonly hud:FireHud;
  readonly spawn:Point & {heading:number};
  guest=false;
  release?:FireDrop;
  private readonly ground:Ground;
  private readonly tuning:typeof rules[Difficulty];
  private readonly remote=new Map<string,{last:number,id:number}>();
  private elapsed=0;
  private untilSpread:number;
  private held=false;
  private nextRelease=0;
  private nextId=1;
  private noticeUntil=0;
  private lastSync=-1;
  private pending?:FireDrop;

  constructor(map:PacificMap,seed:number,difficulty:Difficulty,ground:Ground){
    this.ground=ground;
    this.tuning=rules[difficulty];
    this.untilSpread=this.tuning.spread;
    const [index,deg,depth,radius,villageName]=strips[map][(seed>>>0)%3];
    const island=pacificMaps[map].islands[index];
    const c=Math.cos(deg*Math.PI/180),s=Math.sin(deg*Math.PI/180);
    const at=(u:number,v:number)=>{
      const x=island.x+(island.r*depth-v)*c-u*s;
      const z=island.z+(island.r*depth-v)*s+u*c;
      return {x,z,y:ground(x,z)};
    };
    const cells:FireCell[]=[];
    for(let row=1;row<=4;row++)for(let col=-2;col<=2;col++){
      cells.push({...at(col*radius,row*radius),heat:row===3 && Math.abs(col)===2?.8:0,wet:0});
    }
    const direction=(seed>>>2)&1 ? -1 : 1;
    const start=at(-direction*1070,radius*3);
    const target=cells[direction===1?10:14];
    const clearance=Math.max(0,...cells.map(a=>a.y));
    this.spawn={x:start.x,y:clearance+105,z:start.z,heading:Math.atan2(start.x-target.x,start.z-target.z)};
    this.hud={
      ...copy(target),phase:'playing',cells,village:at(0,0),integrity:1,radius,drops:[],windX:0,windZ:0,
      seconds:this.tuning.seconds,score:0,litres:capacity,capacity,scooping:false,aim:copy(start),onTarget:false,
      ready:false,warning:'',burning:2,contained:0,notice:'',villageName,distance:distance(start,target),
    };
  }

  private notify(text:string){
    this.hud.notice=text;
    this.noticeUntil=this.elapsed+3;
  }

  // The release sight intersects a gravity arc with actual terrain. Walking
  // forward first avoids erroneously aiming through a ridge into another valley.
  private predict({position:p,velocity:v,windX,windZ}:Plane){
    const aim=this.hud.aim;
    const vx=.90*v.x+.1*windX, vz=.90*v.z+.1*windZ;
    let lo=0,hi=0;
    const above=(t:number)=>{
      aim.x=p.x+vx*t;
      aim.z=p.z+vz*t;
      aim.y=Math.max(0,this.ground(aim.x,aim.z));
      return p.y+v.y*t-4.905*t*t>aim.y;
    };
    while(hi<60 && above(hi)){lo=hi;hi+=.2;}
    for(let i=0;i<9;i++){
      const t=.5*(hi+lo);
      if(above(t))lo=t;
      else hi=t;
    }
    above(hi);
    return hi;
  }

  private strength(from:Point,to:Point,litres:number){
    // Allow room to clear the mountain approaches before the water atomises.
    return Math.min(1,litres/1600)*(1-.75*clamp((from.y-to.y-effectiveHeight)/270));
  }

  private impact(drop:FireDrop){
    const h=this.hud;
    const power=this.strength(drop.from,drop.to,drop.litres);
    let extinguished=0,cooled=false,wetted=false;
    for(const cell of h.cells){
      const d=distance(cell,drop.to)/h.radius;
      const dose=power*clamp((2.2-d)/.8);
      if(!dose)continue;
      if(cell.heat>0){
        cell.heat=Math.max(0,cell.heat-dose);
        if(cell.heat<.03){
          cell.heat=0;
          extinguished++;
        }
        cooled=true;
      }
      cell.wet=Math.max(cell.wet,dose);
      wetted=true;
    }
    h.score+=extinguished*200;
    h.contained+=extinguished;
    this.notify(extinguished?extinguished+' out · +'+extinguished*200:
      cooled?'Fire weakened':wetted?'Firebreak laid':'Drop missed');
  }

  // One ignition per interval. Adjacent fuel downwind and uphill burns
  // first. Wet ground can cut off a head fire before it reaches the village.
  private spread(){
    const h=this.hud,r=h.radius;
    let next:FireCell|undefined,best=-Infinity;
    const scale=Math.max(3,Math.hypot(h.windX,h.windZ));
    for(const a of h.cells){
      if(!a.heat)continue;
      for(const b of h.cells){
        if(b.heat || b.wet>.05 || distance(a,b)>r*1.01)continue;
        const alignment=((b.x-a.x)*h.windX+(b.z-a.z)*h.windZ)/(scale*r);
        const slope=(b.y-a.y)/r;
        const danger=(distance(a,h.village)-distance(b,h.village))/r;
        const priority=.45*a.heat+alignment+.18*slope+.58*danger;
        if(priority>best){next=b;best=priority;}
      }
    }
    if(next)next.heat=.35;
  }

  private target(p:Point){
    const h=this.hud;
    let best=Infinity,closest=Infinity;
    const previousX=h.x,previousZ=h.z;
    h.burning=0;
    h.onTarget=false;
    for(const a of h.cells)if(a.heat>0){
      h.burning++;
      const miss=h.ready?distance(a,h.aim):Infinity;
      if(miss<h.radius*1.4 && miss<closest){
        closest=miss;
        h.onTarget=true;
        h.x=a.x;h.y=a.y;h.z=a.z;
      }
      // Favour the active target until another fire is clearly closer.
      const d=distance(a,p)-(a.x===previousX && a.z===previousZ ? h.radius*1.5 : 0);
      if(!h.onTarget && d<best){best=d;h.x=a.x;h.y=a.y;h.z=a.z;}
    }
    h.distance=distance(h,p);
  }

  private tank(dt:number,plane:Plane){
    const h=this.hud,{position:p,velocity:v}=plane;
    const speed=Math.hypot(v.x,v.z)*1.94384;
    const ocean=p.y<=9 && this.ground(p.x,p.z)<0;
    const stable=plane.onWater || Math.abs(v.y)<=5;
    h.scooping=h.litres<capacity && ocean && stable && speed>=20 && speed<=110;
    if(h.scooping){
      h.litres=Math.min(capacity,h.litres+500*dt);
      if(h.litres>capacity-.001){h.litres=capacity;this.notify('Tank full · Climb away');}
    }
    const armed=!plane.onWater && p.y>9 && h.litres>=400 && this.elapsed>=this.nextRelease;
    const seconds=armed?this.predict(plane):0;
    h.ready=armed && seconds>.03;
    h.warning='';
    if(!h.ready){
      if(ocean && !h.scooping && h.litres<capacity)h.warning=!stable?'Level off':speed<20?'Speed up · 20 kt min':'Slow down · 110 kt max';
      else if(h.litres>=400 && (p.y<=9 || plane.onWater))h.warning='Climb to drop';
    }else if(p.y-h.aim.y>effectiveHeight)h.warning='High drop · Reduced effect';
    if(plane.drop && !this.held && h.ready){
      const drop={id:this.nextId++,from:copy(p),to:copy(h.aim),seconds,elapsed:0,litres:Math.round(h.litres)};
      this.release=drop;
      if(this.guest)this.pending=drop;
      h.drops.push(drop);
      h.litres=0;
      h.ready=false;
      this.nextRelease=this.elapsed+3;
      this.notify('Water away');
    }
    this.held=plane.drop;
  }

  update(dt:number,plane:Plane):FireHud{
    const h=this.hud;
    this.release=undefined;
    if(h.phase!=='playing' || dt<=0 || !Number.isFinite(dt))return h;
    h.windX=plane.windX;
    h.windZ=plane.windZ;
    const step=Math.min(h.seconds,dt);
    this.elapsed+=step;
    if(this.elapsed>=this.noticeUntil)h.notice='';
    for(let i=h.drops.length-1;i>=0;i--){
      const drop=h.drops[i],t=drop.elapsed;
      drop.elapsed+=step;
      if(!this.guest && t<drop.seconds && drop.elapsed>=drop.seconds)this.impact(drop);
      if(drop.elapsed>drop.seconds+2)h.drops.splice(i,1);
    }
    if(!this.guest){
      h.seconds=Math.max(0,h.seconds-step);
      let danger=0;
      for(const c of h.cells){
        c.wet=Math.max(0,c.wet-step/100);
        if(c.heat){
          c.heat=Math.min(1,c.heat+step/55);
          danger+=c.heat*clamp((3.1-distance(c,h.village)/h.radius)/2);
        }
      }
      h.integrity=Math.max(0,h.integrity-step*this.tuning.damage*Math.min(2,danger));
      this.untilSpread-=step;
      if(this.untilSpread<=0){this.spread();this.untilSpread+=this.tuning.spread;}
    }
    this.tank(step,plane);
    this.target(plane.position);
    if(!this.guest){
      if(h.integrity<=0)h.phase='failed';
      else if(!h.burning){
        h.phase='success';
        h.score+=Math.round(h.integrity*1000+h.seconds*2);
      }else if(h.seconds<=0)h.phase='failed';
    }
    return h;
  }

  /** Only the shared state crosses the wire. A wingman's water, reticle,
   * input and scoop progress stay local even during a snapshot correction. */
  snapshot():FireSync{
    const h=this.hud;
    const state=[this.elapsed,h.phase==='playing'?0:h.phase==='success'?1:2,h.seconds,h.integrity,h.score,h.contained];
    for(const a of h.cells)state.push(Math.ceil(a.heat*255),Math.round(a.wet*255));
    return {state,drops:h.drops.map(d=>({...d}))};
  }

  private valid(drop:FireDrop){
    return drop && validPoint(drop.from) && validPoint(drop.to) && Number.isSafeInteger(drop.id) && drop.id>0
      && Number.isFinite(drop.seconds) && drop.seconds>.03 && drop.seconds<=60
      && Number.isFinite(drop.elapsed) && drop.elapsed>=0 && drop.elapsed<=drop.seconds+2
      && Number.isInteger(drop.litres) && drop.litres>=400 && drop.litres<=capacity;
  }

  sync(payload:unknown){
    const data=payload as FireSync;
    if(!this.guest || !data || this.hud.phase!=='playing')return false;
    const {state,drops}=data,h=this.hud;
    if(!Array.isArray(state) || state.length!==6+h.cells.length*2 || !state.every(Number.isFinite) ||
       !Array.isArray(drops) || drops.length>64 || !drops.every(d=>this.valid(d)))return false;
    const [time,phase,seconds,integrity,score,count]=state;
    if(time<=this.lastSync || ![0,1,2].includes(phase) || seconds<0 || seconds>this.tuning.seconds ||
       integrity<0 || integrity>1 || score<0 || count<0 || state.slice(6).some(v=>v<0 || v>255))return false;
    this.lastSync=time;
    h.phase=phase===0?'playing':phase===1?'success':'failed';
    h.seconds=seconds;
    h.integrity=integrity;
    h.score=score;
    h.contained=count;
    h.cells.forEach((a,i)=>{a.heat=state[6+2*i]/255;a.wet=state[7+2*i]/255;});
    h.burning=h.cells.filter(c=>c.heat>0).length;
    h.drops=drops.map(d=>({...d}));
    const pending=this.pending;
    if(pending){
      if(pending.elapsed>1 || drops.some(d=>distance(d.from,pending.from)<1))this.pending=undefined;
      else h.drops.push(pending);
    }
    return true;
  }

  acceptDrop(value:unknown,playerId:string){
    const d=value as FireDrop,last=this.remote.get(playerId);
    if(this.guest || this.hud.phase!=='playing' || !this.valid(d) || d.from.y<=9 ||
       (last && (last.id>=d.id || this.elapsed-last.last<2.8)) || this.hud.drops.length>=64)return false;
    // Validate the ballistic endpoint as well as the release pose checked
    // by FireCoop. Reject invented heights and implausible vertical speeds.
    const vy=(d.to.y-d.from.y)/d.seconds+4.905*d.seconds;
    if(Math.abs(vy)>135 || distance(d.from,d.to)>135*d.seconds ||
       Math.abs(d.to.y-Math.max(0,this.ground(d.to.x,d.to.z)))>2)return false;
    this.remote.set(playerId,{last:this.elapsed,id:d.id});
    this.hud.drops.push({from:copy(d.from),to:copy(d.to),litres:d.litres,elapsed:0,id:this.nextId++,seconds:d.seconds});
    return true;
  }
}
