import type {Quaternion} from 'three';
import type {PacificMap} from '../world/PacificMaps.ts';
import type {Difficulty} from '../types.ts';
import type {NatureHud} from './NatureMission.ts';
import {FormationShow} from '../graphics/FormationShow.ts';

type Point={x:number,y:number,z:number};
type Sample={position:Point,velocity:Point,bankDeg:number,onWater:boolean,quaternion?:Quaternion};
export type FormationHud=Omit<NatureHud,'mode'|'diversion'> & {
  mode:'precision',diversion?:never,gatesHit:number,total:number,precision:number,required:number,
  rollBonus:boolean,separation:number
};
export type ShowGate=Point & {bank:number,at:number};
const rules={
  cadet:{radius:87,window:7,required:6,weave:54},
  veteran:{radius:65,window:5,required:8,weave:85},
  ace:{radius:49,window:3.5,required:10,weave:107},
};
const total=12,interval=360,speed=54,quarter=Math.PI*.5;
const clamp=(n:number)=>Math.min(1,Math.max(0,n));
const degrees=180/Math.PI;
const bankChange=(from:number,to:number)=>((to-from+540)%360)-180;

/** The lead demonstrates each manoeuvre 78 m ahead. The desired station
 * belongs to the pilot, so centring a gate never means hitting the lead. */
export class FormationChallenge{
  readonly hud:FormationHud;
  readonly spawn:Point & {heading:number};
  readonly gates:ShowGate[]=[];
  readonly group;
  private readonly art:FormationShow;
  private readonly rule:typeof rules[Difficulty];
  private readonly side:number;
  private readonly east:boolean;
  private readonly previous:Point;
  private readonly station={x:0,y:0,z:0};
  private readonly lead={x:0,y:0,z:0};
  private readonly tangent={x:0,y:0,z:0};
  private altitude=0;
  private elapsed=0;
  private index=0;
  private bank=0;
  private formationTime=0;
  private roll=0;
  private notice='';
  private until=0;

  constructor(map:PacificMap,seed:number,difficulty:Difficulty,ground:(x:number,z:number)=>number){
    this.rule=rules[difficulty];
    this.side=seed&1?-1:1;
    this.east=map==='rift';
    // Fly along the central fjord in the highlands. Sample the entire
    // permitted corridor, including wing clearance and the lead's offset.
    const span=this.rule.weave+this.rule.radius+26;
    let peak=0;
    for(let along=-2400;along<=2800;along+=30)for(let side=-span;side<=span;side+=24){
      peak=Math.max(peak,this.east?ground(along,side):ground(side,-along));
    }
    this.altitude=Math.max(200,peak+this.rule.radius+82);
    this.path(0,this.station);
    this.previous={...this.station};
    this.spawn={...this.station,heading:this.east?-Math.PI/2:0};
    for(let i=1;i<=total;i++){
      const gate={x:0,y:0,z:0,at:i*interval/speed,bank:0};
      gate.bank=this.path(i*interval,gate);
      this.gates.push(gate);
    }
    const {x,y,z}=this.gates[0];
    this.hud={x,y,z,title:'Formation flying',mode:'precision',phase:'playing',radius:this.rule.radius,
      objective:'',detail:'',progress:0,score:0,seconds:this.gates[total-1].at+this.rule.window,rescued:0,
      precision:0,total,gatesHit:0,required:this.rule.required,rollBonus:false,separation:0};
    this.art=new FormationShow(this.gates,this.rule.radius,this.east);
    this.group=this.art.group;
    this.refresh(0);
  }

  // Two mirrored slaloms with a straight roll lane between gates 5 and 7.
  // Curvature determines the coordinated bank, not the player's attitude.
  private path(m:number,out:Point){
    const n=m/interval;
    const u=n<=1?0:n<=5?n-1:n<=7?4:n-3;
    const weave=this.rule.weave*this.side;
    const lateral=weave*Math.cos(quarter*u);
    const forward=m-interval*6;
    out.x=this.east?forward:lateral;
    out.z=this.east?lateral:-forward;
    out.y=this.altitude+16*Math.sin(u*Math.PI/4)**2;
    if(n<1 || (n>=5 && n<7) || n>=total)return 0;
    const ease=clamp(Math.min(n-1,Math.abs(n-5),Math.abs(n-7),total-n)*3);
    return degrees*Math.atan(-lateral*(quarter*speed/interval)**2/9.81)*ease*ease*(3-2*ease);
  }

  private forward(p:Point){return (this.east?p.x:-p.z)+interval*6;}

  private refresh(dt:number){
    const h=this.hud;
    const s=this.elapsed*speed;
    const m=s+78;
    let bank=this.path(m,this.lead);
    this.path(m+3,this.tangent);
    this.tangent.x-=this.lead.x;
    this.tangent.y-=this.lead.y;
    this.tangent.z-=this.lead.z;
    if(this.east)this.lead.z+=32*this.side;
    else this.lead.x+=32*this.side;
    this.lead.y+=11;
    // Roll through the centre of the lane with smooth entry and recovery.
    const roll=clamp((m/interval-5.35)/1.3);
    bank+=360*roll*roll*(3-2*roll);
    this.art.update(dt,this.index,this.lead,this.tangent,bank);
    const g=this.gates[this.index];
    if(!g)return;
    h.x=g.x;h.y=g.y;h.z=g.z;
    const tilt=Math.abs(g.bank)<2?'Level':(g.bank>0?'Right ':'Left ')+Math.round(Math.abs(g.bank))+'°';
    const lane=this.index===5 || this.index===6;
    h.objective='Gate '+(this.index+1)+'/'+total+' · '+(lane&&!h.rollBonus?'Optional roll +500':tilt);
    const ahead=(this.forward(this.previous)-s)/speed;
    const correction=Math.abs(ahead)<.8?'In sync':(ahead<0?'Power up':'Ease back')+' '+Math.abs(ahead).toFixed(1)+' s';
    const tally=h.gatesHit>=h.required?h.gatesHit+' passed':h.gatesHit+'/'+h.required+' needed';
    h.detail=this.elapsed<this.until?this.notice:
      correction+' · '+Math.round(h.separation)+' m off slot · '+tally;
  }

  update(dt:number,plane:Sample){
    const h=this.hud;
    if(h.phase!=='playing' || !Number.isFinite(dt) || dt<=0)return h;
    const start=this.elapsed;
    this.elapsed+=dt;
    const p=plane.position;
    this.path(speed*this.elapsed,this.station);
    h.separation=Math.hypot(p.x-this.station.x,p.y-this.station.y,p.z-this.station.z);
    this.formationTime+=dt*clamp(1-h.separation/(h.radius*1.6));
    h.precision=Math.round(100*this.formationTime/this.elapsed);
    h.seconds=Math.max(0,this.gates[total-1].at+this.rule.window-this.elapsed);
    const before=this.forward(this.previous),after=this.forward(p);
    const rotation=bankChange(this.bank,plane.bankDeg);
    if(!h.rollBonus && before>=5*interval && after<=7*interval && after>before && h.separation<h.radius*1.65){
      this.roll+=rotation;
      if(Math.abs(this.roll)>=335 && Math.abs(plane.bankDeg)<22){
        h.rollBonus=true;
        h.score+=500;
        this.notice='Roll complete · +500';
        this.until=this.elapsed+2;
      }
    }else this.roll=0;
    while(this.index<total){
      const gate=this.gates[this.index],along=(this.index+1)*interval;
      const crossed=before<along && after>=along;
      if(!crossed && this.elapsed<gate.at+this.rule.window)break;
      const f=crossed?(along-before)/(after-before):1;
      const offset=Math.hypot(
        this.previous.x+(p.x-this.previous.x)*f-gate.x,
        this.previous.y+(p.y-this.previous.y)*f-gate.y,
        this.previous.z+(p.z-this.previous.z)*f-gate.z);
      const timing=Math.abs(start+dt*f-gate.at);
      if(crossed && offset<=h.radius && timing<=this.rule.window && !plane.onWater){
        const tilt=Math.abs(bankChange(gate.bank,this.bank+rotation*f));
        // The central gate accepts wings-level in either orientation so an
        // inverted pass in the middle of a roll can still be perfect.
        const bankError=this.index===5?Math.min(tilt,180-tilt):tilt;
        const points=Math.round(100+250*(1-offset/h.radius)+250*(1-timing/this.rule.window)
          +200*clamp(1-bankError/45)+2*h.precision);
        h.gatesHit++;
        h.score+=points;
        this.notice='+'+points+' · '+Math.round(offset)+' m off centre · '+timing.toFixed(1)+' s';
      }else this.notice='Gate missed · Rejoin the lead';
      this.until=this.elapsed+1.65;
      this.index++;
      h.progress=this.index/total;
    }
    this.previous.x=p.x;this.previous.y=p.y;this.previous.z=p.z;
    this.bank=plane.bankDeg;
    this.refresh(dt);
    if(this.index===total){
      h.phase=h.gatesHit>=h.required?'success':'failed';
      h.objective=h.gatesHit+'/'+total+' gates · '+h.precision+'% in station'+(h.rollBonus?' · Roll +500':'');
      h.detail=h.phase==='success'?'Display complete':'Need '+h.required+' gates';
    }
    return h;
  }

  dispose(){this.art.dispose();}
}
