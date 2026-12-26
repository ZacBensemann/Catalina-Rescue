import type {Difficulty} from '../types';
import type {NatureHud} from './NatureMission';
import {metres,type Passage,type Fix} from './NatureRoutes.ts';

// Kilograms for the first crate, final shipment and standby relief pallet.
const jobs=[
  {name:'Medical',first:210,final:310,relief:160,bonus:500,limit:3,time:0},
  {name:'Provisions',first:365,final:405,relief:180,bonus:250,limit:6,time:10},
  {name:'Generators',first:515,final:625,relief:210,bonus:600,limit:5,time:17}
];
const times={
  cadet:{speed:35,turn:110},
  veteran:{speed:42,turn:88},
  ace:{speed:48,turn:78}
};
type Plane={position:Fix,velocity:Fix,onWater:boolean,bankDeg:number};

/** The main contract is two mandatory water deliveries. After the first,
 * completing a relief call earns a fresh window for the last crossing.
 * Flying directly to the final depot always remains a valid option. */
export class CargoContract{
  private readonly job:typeof jobs[number];
  private readonly timing:typeof times[Difficulty];
  private readonly gates:Passage[];
  private readonly h:NatureHud;
  private readonly handling:number;
  private unloaded=false;
  private helped=false;
  private transferring?:Passage;
  private held=0;
  private dry=0;
  private airborne=0;
  private previousSink=0;
  private condition=100;
  private notice='';
  private notify=0;
  constructor(seed:number,difficulty:Difficulty,origin:Fix,gates:Passage[],hud:NatureHud){
    this.job=jobs[(seed>>>0)%3];
    this.timing=times[difficulty];
    this.gates=gates;
    this.h=hud;
    hud.payloadKg=this.job.first+this.job.final+this.job.relief;
    this.handling=2+this.job.first/400;
    this.route(0,this.window(origin,gates[0]));
  }

  private window(a:Fix,b:Fix){
    return Math.max(40,Math.ceil(metres(a,b)/this.timing.speed))+this.timing.turn+this.job.time;
  }

  private route(index:number,seconds:number){
    const h=this.h,g=this.gates[index];
    h.x=g.x;h.z=g.z;h.radius=g.radius;
    h.seconds=seconds;
  }

  private noticeFor(text:string){
    this.notice=text;
    this.notify=4;
  }

  private clearTransfer(){
    this.transferring=undefined;
    this.held=0;
    this.dry=0;
  }

  private deliver(site:Passage){
    const h=this.h,[a,b,c]=this.gates;
    const bonus=Math.round(this.condition*this.job.bonus/100);
    this.clearTransfer();
    if(site===a){
      this.unloaded=true;
      h.payloadKg=this.job.final+this.job.relief;
      h.score+=500+bonus+Math.round(h.seconds);
      const relief=this.window(a,b)-10;
      this.route(2,Math.max(this.window(a,c),relief+5));
      h.diversion={name:b.name,x:b.x,z:b.z,seconds:relief};
      this.noticeFor('First drop complete · Relief call available');
    }else if(site===b){
      this.helped=true;
      h.payloadKg=this.job.final;
      h.score+=950;
      this.route(2,Math.max(h.seconds+20,this.window(b,c)));
      h.diversion=undefined;
      this.noticeFor('Relief +950 · Deadline extended');
    }else{
      h.score+=700+bonus;
      h.payloadKg=0;
      h.diversion=undefined;
      return this.job.name+' delivered'+(this.helped?' · Relief served':'')+' · '+this.condition+'% intact';
    }
  }

  step(dt:number,s:Plane){
    const [a,b,c]=this.gates,p=s.position,h=this.h,main=this.unloaded?c:a;
    const distance=metres(main,p),alternate=h.diversion?metres(b,p):Infinity;
    const nearest=alternate<distance?b:main;
    const range=Math.min(distance,alternate),speed=Math.hypot(s.velocity.x,s.velocity.z)*1.94384;
    this.notify=Math.max(0,this.notify-dt);
    // A wave lifting the hull during taxi is not another high-speed impact.
    if(!s.onWater){
      this.airborne+=dt;
      this.previousSink=-s.velocity.y;
    }else{
      if(this.airborne>2){
        const rough=Math.max(0,this.previousSink-this.job.limit)+Math.max(0,Math.abs(s.bankDeg)-9)/5;
        const loss=Math.min(this.condition,Math.round(rough*8));
        if(loss){
          this.condition-=loss;
          this.noticeFor('Hard landing · '+this.condition+'% intact');
        }
      }
      this.airborne=0;
    }
    const duration=nearest===b?2:this.handling;
    if(this.transferring!==nearest || range>nearest.radius || speed>25)this.clearTransfer();
    if(range<=nearest.radius && speed<=25 && s.onWater){
      this.transferring=nearest;
      this.held+=Math.min(dt,nearest===b?h.diversion!.seconds:dt);
      this.dry=0;
    }else if(this.transferring){
      this.dry+=dt;
      if(p.y>6||this.dry>.5)this.clearTransfer();
    }
    if(this.held>=duration-1e-7){
      const done=this.deliver(nearest);
      if(done)return done;
    }else if(h.diversion){
      h.diversion.seconds-=dt;
      if(h.diversion.seconds<=1e-7){
        h.diversion=undefined;
        this.noticeFor('Relief call closed · Continue to final depot');
        if(this.transferring===b)this.clearTransfer();
      }
    }
    const primary=this.unloaded?c:a;
    const progress=Math.min(1,this.held/duration);
    h.progress=this.unloaded?(this.helped?.68+.32*progress:.5+(nearest===b?.18:.5)*progress):.5*progress;
    h.objective=(this.unloaded?'2/2 ':'1/2 ')+this.job.name+' · '+primary.name;
    const mass=h.payloadKg+' kg · ';
    const cut=speed>78?700:500;
    if(this.transferring){
      h.detail=(this.transferring===b?'Relief':'Unloading')+' '+Math.floor(progress*100)+'% · Hold ≤25 kt';
    }else if(this.notify>0)h.detail=this.notice;
    else if(s.onWater && this.unloaded && range>500)h.detail=mass+'Takeoff flaps · Full power';
    else if(s.onWater)h.detail=mass+'Taxi within 80 m at ≤25 kt';
    else if(range<=cut)h.detail=mass+'Idle · Land short · Taxi ≤25 kt';
    else h.detail=mass+this.condition+'% intact · Idle at '+cut+' m';
  }
}
