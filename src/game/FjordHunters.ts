import type {AlpinePilot} from './AlpineRescue.ts';

export type HunterPose={x:number,y:number,z:number,heading:number,pitch:number,bank:number};
type Terrain=(x:number,z:number)=>number|null;
type Point=Pick<HunterPose,'x'|'y'|'z'>;
type Pursuit={
  pose:HunterPose, speed:number, wantedSpeed:number, wantedBank:number, wantedPitch:number, next:number,
  seen?:string, fix:Point, vx:number, vz:number, lost:number,
  tracking?:string, held:number, approach:number, overshoot:number
};
const clamp=(x:number,r:number)=>Math.max(-r,Math.min(r,x));
const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const cone=Math.cos(16*Math.PI/180);
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

// Use the same terrain occlusion for a pilot looking back and for pursuers.
export function fjordSight(terrain:Terrain,a:Point,b:Point,d:number){
  const steps=Math.ceil(d/16);
  for(let i=1;i<steps;i++){
    const t=i/steps;
    const h=terrain(a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t)??0;
    if(Math.max(0,h)>=a.y+(b.y-a.y)*t)return false;
  }
  return true;
}

/** Host-side visual pursuit. Only six pose values per aircraft cross the wire.
 * Pilots can hide behind a ridge or reverse inside a hunter's turning circle. */
export class FjordHunters {
  readonly hunters:HunterPose[]=[];
  private readonly pair:Pursuit[]=[];
  private readonly terrain:Terrain;
  lock=0;
  lockTarget?:string;

  private readonly lockSeconds:number;
  constructor(terrain:Terrain,lockSeconds=2.5){
    this.terrain=terrain;
    this.lockSeconds=lockSeconds;
  }

  reset(){
    this.pair.length=this.hunters.length=0;
    this.lock=0;
    this.lockTarget=undefined;
  }

  private floor(x:number,z:number){return Math.max(0,this.terrain(x,z)??0);}

  private launch(p:AlpinePilot,heading:number){
    const s=Math.sin(heading),c=Math.cos(heading);
    for(const side of [-1,1]){
      const aft=side<0?540:655;
      const x=p.x+aft*s+side*155*c,z=p.z+aft*c-side*155*s;
      let y=p.y+(side<0?45:85);
      // A formation entering from a valley bend may have a wall behind it.
      for(let d=0;d<=680;d+=20)y=Math.max(y,this.floor(x-d*s,z-d*c)+115);
      const pose={x,y,z,heading:angle(heading),pitch:0,bank:0};
      this.hunters.push(pose);
      const speed=Math.max(90,Math.min(184,p.speed+7));
      this.pair.push({pose,speed,wantedSpeed:speed,wantedBank:0,wantedPitch:0,next:0,
        fix:{x:p.x,y:p.y,z:p.z},vx:-s*p.speed,vz:-c*p.speed,lost:0,held:0,approach:heading,overshoot:0});
    }
  }

  // Compare banked arcs, including roll-in, rather than a ray along the nose.
  // A side valley can be safer than pulling straight up into a cliff.
  private steer(h:Pursuit,desired:number,pitch:number){
    const p=h.pose;
    let best=Infinity;
    for(const command of [desired,0,-1.08,1.08,desired*.5]){
      let x=p.x,z=p.z,yaw=p.heading,bank=p.bank,climb=-.46,cost=0;
      for(let i=1;i<=24;i++){
        const t=i*.32;
        bank+=clamp(command-bank,.32*1.1);
        yaw+=Math.tan(bank)*.32*10/h.speed;
        const s=Math.sin(yaw),c=Math.cos(yaw);
        x-=s*h.speed*.32;
        z-=c*h.speed*.32;
        const floor=Math.max(this.floor(x,z),this.floor(x+c*15,z-s*15),this.floor(x-c*15,z+s*15));
        const rise=floor+70-p.y;
        const slope=Math.atan2(rise,h.speed*t);
        climb=Math.max(climb,slope);
        cost+=Math.max(0,rise-h.speed*t*.40)*.08;
      }
      cost+=Math.abs(command-desired)+Math.max(0,climb-pitch)*3;
      if(cost>=best)continue;
      best=cost;
      h.wantedBank=command;
      h.wantedPitch=Math.max(pitch,Math.min(.55,climb+.035));
    }
  }

  private plan(h:Pursuit,pilots:readonly AlpinePilot[],mist:number,side:number){
    const p=h.pose;
    if(h.overshoot>0){
      this.steer(h,0,.07);
      return;
    }
    let target:AlpinePilot|undefined,best=Infinity;
    for(const pilot of pilots){
      const d=distance(p,pilot);
      if(d>1700-1400*mist || pilot.onWater || !Number.isFinite(d+pilot.speed))continue;
      const ahead=-(pilot.x-p.x)*Math.sin(p.heading)-(pilot.z-p.z)*Math.cos(p.heading);
      const score=d+(h.seen===pilot.id?-190:0)+(side>0 && this.pair[0].seen===pilot.id?500:0);
      if(ahead<-.45*d || score>=best || !fjordSight(this.terrain,p,pilot,d))continue;
      target=pilot;
      best=score;
    }
    if(target){
      if(h.seen===target.id && h.lost>0){
        const dx=target.x-h.fix.x,dz=target.z-h.fix.z;
        const scale=1/Math.max(h.lost,Math.hypot(dx,dz)/125);
        h.vx+=(dx*scale-h.vx)*.35;
        h.vz+=(dz*scale-h.vz)*.35;
        // A break inside the attacker's turn radius forces a fly-through.
        // Compare measured track with the approach at first warning, so
        // banking the nose to follow cannot preserve a lock indefinitely.
        if(h.held>.3 && Math.hypot(h.vx,h.vz)>25 &&
          Math.abs(angle(Math.atan2(-h.vx,-h.vz)-h.approach))>11*Math.PI/180){
          h.seen=undefined;
          h.overshoot=4;
          this.steer(h,0,.07);
          return;
        }
      }else{
        h.vx=-Math.sin(p.heading)*target.speed;
        h.vz=-Math.cos(p.heading)*target.speed;
      }
      h.fix.x=target.x;h.fix.y=target.y;h.fix.z=target.z;
      h.lost=0;
    }
    h.seen=target?.id;
    // Flank from opposite sides. After losing sight fly the last known track,
    // then search in a bank instead of following a hidden pilot's updates.
    const lead=Math.min(h.lost,3)+(side<0?.45:1.55);
    const flank=side*Math.max(0,Math.min(115,(distance(p,h.fix)-255)*.35));
    const dx=h.fix.x+h.vx*lead+flank*Math.cos(p.heading)-p.x;
    const dz=h.fix.z+h.vz*lead-flank*Math.sin(p.heading)-p.z;
    const turn=angle(Math.atan2(-dx,-dz)-p.heading);
    const pitch=Math.atan2(h.fix.y+8-p.y,Math.hypot(dx,dz));
    this.steer(h,h.lost>4?side*.88:clamp(turn*3.5,1.08),clamp(pitch,.38));
    // Straight runs invite an overtake even at full Corsair power. Fast
    // hunters need a wider turn, lose speed in a break and cannot pivot.
    const pursuit=target?Math.min(198,target.speed+(side<0?18:22)):92;
    h.wantedSpeed=Math.max(86,pursuit-25*Math.abs(h.wantedBank));
  }

  step(dt:number,pilots:readonly AlpinePilot[],mist:number,heading=0):string|undefined{
    if(this.lock===1)return this.lockTarget;
    if(!Number.isFinite(dt) || dt<0)return;
    const first=pilots.find(p=>!p.onWater && Number.isFinite(p.x+p.y+p.z+p.speed));
    if(!this.pair.length && first)this.launch(first,Number.isFinite(heading)?heading:0);
    mist=Number.isFinite(mist)?Math.max(0,Math.min(1,mist)):0;
    for(let left=Math.min(dt,1);left>1e-9;){
      const t=Math.min(.05,left);
      left-=t;
      this.lock=0;
      this.lockTarget=undefined;
      for(const h of this.pair){
        const p=h.pose;
        h.lost+=t;
        h.overshoot=Math.max(0,h.overshoot-t);
        h.next-=t;
        if(h.next<=1e-9){
          h.next=.2;
          this.plan(h,pilots,mist,h===this.pair[0]?-1:1);
        }
        h.speed+=clamp(h.wantedSpeed-h.speed,6*t);
        p.bank+=clamp(h.wantedBank-p.bank,1.1*t);
        p.pitch+=clamp(h.wantedPitch-p.pitch,.34*t);
        p.heading=angle(p.heading+Math.tan(p.bank)*10*t/h.speed);
        const s=Math.sin(p.heading),c=Math.cos(p.heading),flat=Math.cos(p.pitch);
        p.x-=s*flat*h.speed*t;
        p.z-=c*flat*h.speed*t;
        p.y=Math.max(p.y+Math.sin(p.pitch)*h.speed*t,this.floor(p.x,p.z)+18);
        const target=h.seen && pilots.find(a=>a.id===h.seen && !a.onWater);
        let tracking=false;
        if(target){
          const d=distance(p,target);
          const front=flat*(s*(p.x-target.x)+c*(p.z-target.z))+Math.sin(p.pitch)*(target.y-p.y);
          tracking=d<=225-125*mist && front>d*cone && fjordSight(this.terrain,p,target,d);
        }
        if(tracking && h.tracking!==h.seen)h.approach=Math.atan2(-h.vx,-h.vz);
        h.held=tracking?(h.tracking===h.seen?h.held:0)+t:0;
        h.tracking=tracking?h.seen:undefined;
        if(h.held>this.lock*this.lockSeconds){
          this.lock=Math.min(1,(h.held+1e-9)/this.lockSeconds);
          this.lockTarget=h.tracking;
        }
      }
      if(this.lock===1)return this.lockTarget;
    }
  }
}
