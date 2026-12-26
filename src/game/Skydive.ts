// Coordinates use each region's local datum. Negative terrain denotes
// water even when the surface of a second lake sits above that datum.
export const DZ_X=-127,DZ_Z=34,DZ_RADIUS=50,MIN_JUMP=600,MAX_RANGE=1600;
export type DropZone={x:number,y:number,z:number};
export const MOTUEKA:DropZone=Object.freeze({x:DZ_X,y:11,z:DZ_Z});
export const distanceToDZ=(x:number,z:number,zone:DropZone=MOTUEKA)=>Math.hypot(x-zone.x,z-zone.z);
const clamp=(n:number)=>Number.isFinite(n)?Math.max(-1,Math.min(1,n)):0;
const reserve=240,openingTime=2;

/** Local coordinates are east, up, south. Heading is clockwise from north. */
export class Skydive {
  x:number;y:number;z:number;yaw:number;
  vy=0;
  agl:number;
  phase:'freefall'|'opening'|'canopy'|'landed'='freefall';
  score=0;
  distance:number;
  safe=false;
  speed=26;
  flare=0;
  impactSpeed=0;
  private inflation=0;
  private entryVy=0;
  public readonly zone:DropZone;

  constructor(x:number,y:number,z:number,yaw:number,zone:DropZone=MOTUEKA){
    this.x=x;this.y=y;this.z=z;this.yaw=yaw;
    this.zone=zone;
    this.agl=Math.max(0,y-zone.y);
    this.distance=distanceToDZ(x,z,zone);
  }

  private clearance(floor:number,waterLevel?:(x:number,z:number)=>number){
    const surface=floor<0 ? waterLevel?.(this.x,this.z)??0 : floor;
    this.agl=Math.max(0,this.y-surface);
    return surface;
  }

  step(dt:number,turn:number,drive:number,deploy:boolean,ground:(x:number,z:number)=>number,
      waterLevel?:(x:number,z:number)=>number):void{
    if(this.phase==='landed' || !Number.isFinite(dt) || dt<0)return;
    turn=clamp(turn);
    drive=clamp(drive);
    this.clearance(ground(this.x,this.z),waterLevel);
    // Short steps keep steering, deployment and the reserve independent of
    // rendering cadence, including a slow frame at the edge of the field.
    while(dt>1e-10){
      const h=Math.min(dt,1/120);
      dt-=h;
      if(this.phase==='freefall' && (deploy || this.agl<=reserve)){
        this.phase='opening';
        this.entryVy=this.vy;
      }
      const forward=Math.max(0,drive),brake=Math.max(0,-drive);
      const lastVy=this.vy;
      let targetSpeed:number;
      if(this.phase==='freefall'){
        // Quadratic drag limits a belly-down fall to about 50 m/s.
        this.vy-=9.81*(1-(this.vy/50)**2)*h;
        targetSpeed=4*(1-brake)+12*forward;
      }else{
        this.flare=brake*Math.max(0,Math.min(1,(12-this.agl)/4));
        const sink=5.5+.9*forward-3.5*this.flare;
        if(this.phase==='opening'){
          this.inflation=Math.min(1,this.inflation+h/openingTime);
          const t=this.inflation;
          this.vy=this.entryVy-(this.entryVy+sink)*t*t*(3-2*t);
          if(t>=1-1e-10)this.phase='canopy';
        }else{
          this.vy+=(-sink-this.vy)*(1-Math.exp(-3*h));
        }
        targetSpeed=7*(1-brake)+13*forward;
      }
      const angle=turn*(this.phase==='freefall'?2.4:1.55)*h;
      const heading=this.yaw+angle/2;
      this.yaw+=angle;
      const oldSpeed=this.speed;
      this.speed+=(targetSpeed-this.speed)*(1-Math.exp(-1.25*h));
      const travel=(oldSpeed+this.speed)*.5*h;
      this.x+=Math.sin(heading)*travel;
      this.z-=Math.cos(heading)*travel;
      this.y+=(lastVy+this.vy)*.5*h;
      const floor=ground(this.x,this.z);
      const surface=this.clearance(floor,waterLevel);
      if(this.agl===0){
        this.land(floor,surface);
        return;
      }
    }
    this.distance=distanceToDZ(this.x,this.z,this.zone);
  }

  private land(floor:number,surface:number){
    this.distance=distanceToDZ(this.x,this.z,this.zone);
    this.impactSpeed=-this.vy;
    this.safe=floor>=0 && this.phase==='canopy' && this.impactSpeed<=7 && this.speed<=12;
    if(this.safe){
      // A safe arrival earns partial credit out to 250 m. The inner field
      // rewards fine steering, and the final 100 points depend on the flare.
      const field=Math.max(0,1-this.distance/250);
      const aim=Math.max(0,1-this.distance/DZ_RADIUS);
      const flare=Math.max(0,Math.min(1,(5.5+this.vy)/3.5));
      this.score=Math.round(400*field+aim*(500+100*flare));
    }
    this.y=surface;
    this.vy=this.speed=0;
    this.phase='landed';
  }
}
