import {Quaternion,Vector3} from 'three';

// Arena snapshots arrive about every 50 ms. Coast through ordinary jitter,
// never beyond one and a half ticks or twelve metres from the last sample.
const horizon=.075;
const maxTravel=12-1e-8; // Leave room for rounding at world coordinates.
// FlightDynamics caps dives at 1.45 × rated speed. The Mustang reaches
// 194 × 1.45 = 281.3 m/s. Round up for quantized network components.
const maxSpeed=282;
const stale=.25;
const teleport=100;
const streamTimeoutMs=800;

// Stopped aircraft can legitimately send the same pose every tick. Expire
// contacts only when the whole stream goes quiet, independent of frame rate.
export function remoteStreamExpired(receivedAt:number,now:number):boolean {
  return now-receivedAt>=streamTimeoutMs;
}

/** One reusable display pose per aircraft. Never feed prediction back to the referee. */
export class RemoteMotion {
  readonly position=new Vector3();
  readonly quaternion=new Quaternion();
  readonly velocity=new Vector3();
  private readonly sample=new Float64Array(10);
  private readonly target=new Vector3();
  private readonly rotation=new Quaternion();
  private life?:number;
  private age=0;
  private predictionLimit=horizon;
  private coasting=false;
  private settling=false;

  get hasPose():boolean {return this.life!==undefined;}

  reset():void {
    this.life=undefined;
    this.velocity.set(0,0,0);
    this.coasting=false;
    this.settling=false;
  }

  private teleported():boolean {
    // A burst of packets after a gap can arrive while the display is still
    // catching up. Measure discontinuities between authoritative positions.
    const dx=this.target.x-this.sample[0],dy=this.target.y-this.sample[1],dz=this.target.z-this.sample[2];
    if(dx*dx+dy*dy+dz*dz<=teleport*teleport)return false;
    if(this.age<stale || this.age*1000>=streamTimeoutMs)return true;
    // Compare against the last *received* velocity. The displayed velocity
    // goes to zero while waiting and would misclassify a fast flyby as a warp.
    const vx=this.sample[7],vy=this.sample[8],vz=this.sample[9];
    const speed=Math.hypot(vx,vy,vz);
    const duration=this.age*Math.min(1,maxSpeed/Math.max(1,speed));
    const tolerance=15+speed*duration*.2;
    return Math.hypot(dx-vx*duration,dy-vy*duration,dz-vz*duration)>tolerance;
  }

  step(dt:number,pose:readonly number[],life:number,frozen=false,elapsed=dt):this {
    // The relay may repeat a stale pose in a freshly decoded array. Compare
    // values rather than treating that packet as permission to coast again.
    let changed=false;
    for(let i=0;i<10;i++){
      if(!Number.isFinite(pose[i])){
        this.reset();
        return this;
      }
      if(pose[i]!==this.sample[i])changed=true;
    }
    const snap=this.life!==life || frozen || !Number.isFinite(dt) || dt>=stale;
    if(!snap && dt<=0)return this;
    this.age+=elapsed;
    if(changed || snap){
      this.target.fromArray(pose);
      const jump=!snap && this.teleported();
      this.rotation.fromArray(pose,3).normalize();
      this.velocity.fromArray(pose,7).clampLength(0,maxSpeed);
      // Preserve fighter speed for lead calculations while bounding visual drift.
      this.predictionLimit=Math.min(horizon,maxTravel/Math.max(1,this.velocity.length()));
      // Ease a short outage correction, but require a second fresh sample
      // before predicting again. Never drag a wreck into a new life.
      this.settling=!snap && !jump && this.age>=stale;
      this.coasting=!snap && !jump && !this.settling;
      this.age=0;
      this.life=life;
      for(let i=0;i<10;i++)this.sample[i]=pose[i];
      if(snap || jump){
        this.position.copy(this.target);
        this.quaternion.copy(this.rotation);
        if(frozen)this.velocity.set(0,0,0);
        return this;
      }
    }else if(this.age>=stale){
      this.velocity.set(0,0,0);
      return this;
    }
    if(!this.coasting && !this.settling)return this;
    this.target.fromArray(this.sample);
    // Integrate most of the reported speed directly. Leave a small reserve
    // for smoothing packet jitter, rather than filtering all forward motion.
    // Limit prediction along the latest track, even on a late render frame.
    if(this.coasting){
      const v=this.velocity, p=this.position, t=this.target;
      const radiusSq=v.lengthSq()*this.predictionLimit*this.predictionLimit;
      const before=p.distanceToSquared(t);
      const advance=dt*.94;
      p.addScaledVector(v,advance);
      // Bound the whole coast vector during turns. Outside the sphere after
      // packet loss, only accept motion that closes the gap. Never snap back.
      const after=p.distanceToSquared(t);
      if(after>radiusSq && after>before){
        if(before>radiusSq)p.addScaledVector(v,-advance);
        else p.lerp(t,1-Math.sqrt(radiusSq/after));
      }
      t.addScaledVector(v,Math.min(this.age,this.predictionLimit));
    }
    // Trust velocity through small packet timing errors while keeping fast
    // corrections for larger gaps and aircraft that have stopped.
    const correction=this.settling ? 20 :
      this.position.distanceToSquared(this.target)<=this.velocity.lengthSq()*horizon*horizon ? 8 : 13;
    this.position.lerp(this.target,1-Math.exp(-correction*dt));
    this.quaternion.slerp(this.rotation,1-Math.exp(-23*dt));
    return this;
  }
}
