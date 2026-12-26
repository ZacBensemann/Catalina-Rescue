import {Vector3} from 'three';
import type {MissionEntities} from '../entities/MissionEntities';
import type {FlightDynamics} from '../physics/FlightDynamics';

/** Local Catalina exhaust trails. Arena aircraft have their own emitter. */
export class FormationSmoke {
  private readonly source=new Vector3();
  private readonly drift=new Vector3(1,3,0);
  private readonly remaining=new Float64Array(2);

  reset(){
    this.remaining.fill(0);
  }

  update(dt:number,f:FlightDynamics,entities:MissionEntities):void{
    if(!(dt>0) || !Number.isFinite(dt))return;
    for(let side=0;side<2;side++){
      const damage=side?f.rightEngineDamage:f.leftEngineDamage;
      if(!(damage>0)){
        this.remaining[side]=0;
        continue;
      }
      // Emit immediately on damage, then six times per simulated second,
      // matching Arena.trail. Carry fractional time but skip missed puffs
      // after a hitch instead of stacking them at the current position.
      this.remaining[side]-=dt;
      if(this.remaining[side]>=-1e-9)continue;
      this.remaining[side]+=1/6;
      if(this.remaining[side]<-1e-9)this.remaining[side]=1/6;
      // Outboard end of each collector stack, transformed with the airframe.
      this.source.set(side?4.66:-4.66,3.02,-2.095).applyQuaternion(f.quaternion).add(f.position);
      const failed=damage>=100;
      entities.spawnSoftSmoke(this.source,failed?0x282422:0x716b62,1.1,failed?6:4,
        failed?1.5:.9,failed?.68:.4,this.drift);
    }
  }
}
