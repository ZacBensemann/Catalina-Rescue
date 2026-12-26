import {Group,PerspectiveCamera,Quaternion,Vector3} from 'three';

const up=new Vector3(0,1,0);

/** Align XR reference space with the aircraft seat. Three applies each
 * tracked eye pose to camera.parent.matrixWorld during stereo rendering. */
export class SeatedRig {
  readonly camera=new PerspectiveCamera(64,1,.04,50000);
  private readonly seat=new Group();
  private readonly anchor=new Vector3();
  private readonly inverseHeading=new Quaternion();
  private readonly axis=new Vector3();
  private calibrate=true;

  constructor(){
    this.seat.add(this.camera);
  }

  place(eye:Vector3,aircraft:Quaternion,pose:XRRigidTransform):void{
    // The viewer pose keeps pre-render camera queries in the same frame as
    // the headset. Eye separation and projection remain WebXR's responsibility.
    const {position:p,orientation:q}=pose;
    this.camera.position.set(p.x,p.y,p.z);
    this.camera.quaternion.set(q.x,q.y,q.z,q.w).normalize();
    if(this.calibrate){
      this.anchor.copy(this.camera.position);
      const axis=this.axis.set(0,0,-1).applyQuaternion(this.camera.quaternion);
      // Looking vertically leaves no horizontal forward vector. In that
      // case infer heading from the horizontal direction of the right ear.
      let yaw=Math.atan2(-axis.x,-axis.z);
      if(axis.x*axis.x+axis.z*axis.z<1e-8){
        axis.set(1,0,0).applyQuaternion(this.camera.quaternion);
        yaw=Math.atan2(-axis.z,axis.x);
      }
      this.inverseHeading.setFromAxisAngle(up,-yaw);
      this.calibrate=false;
    }
    // Subtract only the initial head position. Leaning and looking around
    // after calibration must move the viewer naturally within the cockpit.
    this.seat.quaternion.multiplyQuaternions(aircraft,this.inverseHeading);
    this.seat.position.copy(this.anchor).applyQuaternion(this.seat.quaternion).negate().add(eye);
    this.seat.updateMatrixWorld(true);
  }

  /** Anchor the next tracked frame, even if tracking is currently suspended. */
  recenter():void{
    this.calibrate=true;
  }

  reset():void{
    this.recenter();
    this.anchor.set(0,0,0);
    this.inverseHeading.identity();
    this.camera.position.set(0,0,0);
    this.camera.quaternion.identity();
    this.seat.position.set(0,0,0);
    this.seat.quaternion.identity();
    this.seat.updateMatrixWorld(true);
  }
}
