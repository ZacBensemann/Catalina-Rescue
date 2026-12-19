import {Quaternion,Vector3} from 'three';

// Arena snapshots arrive about every 50 ms. Coast through ordinary jitter,
// never beyond one and a half ticks or twelve metres from the last sample.
const horizon=.075;
const maxTravel=12;
const maxSpeed=220;
const stale=.25;
const teleportSq=100*100;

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

  reset():void {
    this.life=undefined;
    this.velocity.set(0,0,0);
    this.coasting=false;
    this.settling=false;
  }

  step(dt:number,pose:readonly number[],life:number,frozen=false):this {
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
    this.age+=dt;
    if(changed || snap){
      this.target.fromArray(pose);
      const jump=this.target.distanceToSquared(this.position)>teleportSq;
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
    if(this.coasting)this.target.addScaledVector(this.velocity,Math.min(this.age,this.predictionLimit));
    this.position.lerp(this.target,1-Math.exp(-(this.settling?20:32)*dt));
    this.quaternion.slerp(this.rotation,1-Math.exp(-23*dt));
    return this;
  }
}
