import {Object3D,PerspectiveCamera,Quaternion,Scene,Vector3} from 'three';
import {CrashBlast} from './CrashBlast.ts';
import {CrashFragments} from './CrashFragments.ts';

// A local destruction camera. The room clock and respawn authority stay live.
export class CrashReplay {
  private elapsed=0;
  private readonly fragments:CrashFragments;
  private readonly blast:CrashBlast;
  private readonly focus:Vector3;
  private readonly offset:Vector3;
  private readonly surface:(x:number,z:number)=>number;
  readonly label:string;
  get done(){return this.elapsed>=3.2;}

  constructor(scene:Scene,source:Object3D,position:Vector3,rotation:Quaternion,velocity:Vector3,
    surface:(x:number,z:number)=>number,water:boolean){
    this.surface=surface;
    const p=position.clone();
    const floor=surface(p.x,p.z);
    const airborne=p.y-floor>16;
    this.label=airborne?'AIRFRAME DESTROYED':water?'WATER IMPACT':'GROUND IMPACT';
    this.fragments=new CrashFragments(scene,source,p,rotation,velocity);
    if(!airborne)p.y=floor;
    this.blast=new CrashBlast(scene,p,water && !airborne,!water && !airborne ? surface : undefined);
    this.focus=p.clone();
    this.focus.y+=4;
    const heading=velocity.clone().setY(0);
    if(heading.lengthSq()<1)heading.set(0,0,-1);
    heading.normalize();
    this.offset=new Vector3(-heading.z,0,heading.x).multiplyScalar(31).addScaledVector(heading,-26);
    // Choose the clearer side of a ridge and lift the camera over intervening ground.
    const other=this.offset.clone().addScaledVector(heading,52).negate();
    const lift=(v:Vector3)=>{
      let height=11;
      for(let i=1;i<=10;i++){
        const t=i/10;
        height=Math.max(height,(surface(p.x+t*v.x,p.z+t*v.z)+2-this.focus.y)/t);
      }
      return height;
    };
    this.offset.y=lift(this.offset);
    other.y=lift(other);
    if(other.y<this.offset.y)this.offset.copy(other);
  }

  update(dt:number,camera:PerspectiveCamera){
    if(this.done)return;
    dt=Math.min(.15,dt);
    this.elapsed+=dt;
    this.blast.update(dt);
    this.fragments.update(dt,this.surface);
    const distance=Math.max(1,.78/camera.aspect)*Math.tan(Math.PI/6)/Math.tan(camera.fov*Math.PI/360);
    camera.position.copy(this.focus).addScaledVector(this.offset,distance*(1+.045*this.elapsed));
    camera.position.y=Math.max(camera.position.y,this.surface(camera.position.x,camera.position.z)+5);
    camera.up.set(0,1,0);
    camera.lookAt(this.focus);
    camera.updateMatrixWorld();
  }

  dispose(){
    this.fragments.dispose();
    this.blast.dispose();
  }
}
