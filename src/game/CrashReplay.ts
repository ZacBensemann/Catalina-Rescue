import {MathUtils,Object3D,PerspectiveCamera,Quaternion,Scene,Vector3} from 'three';
import {CrashBlast} from './CrashBlast.ts';
import {CrashFragments} from './CrashFragments.ts';
import {CrashContactFX} from './CrashContactFX.ts';

// A local destruction camera. The room clock and respawn authority stay live.
export class CrashReplay {
  private elapsed=0;
  private readonly fragments:CrashFragments;
  private readonly blast:CrashBlast;
  private readonly contacts:CrashContactFX;
  private readonly onContact=(p:Vector3,v:Vector3,wet:boolean)=>this.contacts.hit(p,v,wet);
  private readonly origin:Vector3;
  private readonly focus:Vector3;
  private readonly target=new Vector3();
  private readonly offset:Vector3;
  private lift=0;
  private readonly water:boolean;
  private readonly surface:(x:number,z:number)=>number;
  readonly label:string;
  get done(){return this.elapsed>=3.2;}

  constructor(scene:Scene,source:Object3D,position:Vector3,rotation:Quaternion,velocity:Vector3,
    surface:(x:number,z:number)=>number,water:boolean){
    this.surface=surface;
    this.water=water;
    const p=position.clone();
    const floor=surface(p.x,p.z);
    const airborne=p.y-floor>16;
    this.label=airborne?'AIRFRAME DESTROYED':water?'WATER IMPACT':'GROUND IMPACT';
    this.fragments=new CrashFragments(scene,source,p,rotation,velocity);
    if(!airborne)p.y=floor;
    this.blast=new CrashBlast(scene,p,water && !airborne,!water && !airborne ? surface : undefined);
    this.contacts=new CrashContactFX(scene);
    this.origin=p.clone();
    this.origin.y+=4;
    this.focus=this.origin.clone();
    const heading=velocity.clone().setY(0);
    if(heading.lengthSq()<1)heading.set(0,0,-1);
    heading.normalize();
    this.offset=new Vector3(-heading.z,0,heading.x).multiplyScalar(31).addScaledVector(heading,-26);
    // Choose the clearer side of a ridge and lift the camera over intervening ground.
    const other=this.offset.clone().addScaledVector(heading,52).negate();
    if(this.clearance(other)<this.clearance(this.offset))this.offset.copy(other);
  }

  // Sample the actual sightline, including the extra setback in portrait.
  // Clearance grows from 1 m at the subject to 5 m at the camera.
  private clearance(v:Vector3){
    const p=this.focus;
    let lift=0;
    for(let i=1;i<=12;i++){
      const t=i/12;
      lift=Math.max(lift,(this.surface(p.x+t*v.x,p.z+t*v.z)+1+4*t-p.y)/t);
    }
    return lift;
  }

  update(dt:number,camera:PerspectiveCamera){
    if(this.done)return;
    dt=Math.min(.15,dt);
    this.elapsed+=dt;
    this.blast.update(dt);
    this.contacts.update(dt);
    this.fragments.update(dt,this.surface,this.water,this.onContact);
    // Let the initial flash read before following the tumbling fuselage.
    // Ease through bounces, keeping the sightline clear on steep slopes.
    const piece=this.fragments.centerPiece;
    if(piece){
      const follow=MathUtils.smoothstep(this.elapsed,.22,2.2);
      this.target.lerpVectors(this.origin,piece,follow);
      this.target.y+=2*follow;
      this.focus.lerp(this.target,1-Math.exp(-7*dt));
      this.focus.y=Math.max(this.focus.y,this.surface(this.focus.x,this.focus.z)+2);
    }
    const distance=Math.max(1,.85/camera.aspect)*Math.tan(Math.PI/6)/Math.tan(camera.getEffectiveFOV()*Math.PI/360);
    const pullback=MathUtils.smoothstep(this.elapsed,0,3.2);
    const arm=camera.position.copy(this.offset).multiplyScalar(distance*(1+.2*pullback));
    arm.applyAxisAngle(Object3D.DEFAULT_UP,.24*pullback);
    const height=Math.max((11+6*pullback)*distance,this.clearance(arm));
    this.lift=Math.max(height,MathUtils.damp(this.lift,height,4,dt));
    arm.y=this.lift;
    arm.add(this.focus);
    camera.up.set(0,1,0);
    camera.lookAt(this.focus);
    camera.updateMatrixWorld();
  }

  dispose(){
    this.contacts.dispose();
    this.fragments.dispose();
    this.blast.dispose();
  }
}
