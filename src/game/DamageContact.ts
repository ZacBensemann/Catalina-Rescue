import type {Vector3} from 'three';
import {scarMounts} from '../graphics/ScarMounts.ts';

interface DamageRow {
  life:number;
  hp:number;
  surfaces?:readonly number[];
  engines?:readonly number[];
  leak?:boolean;
  graze?:number;
  fire?:{mask:number;age:number};
}

/** One sample per visible aircraft. Offline rows may reuse the same arrays. */
export class DamageContact {
  private life?:number;
  private hp=0;
  private readonly sections=[0,0,0,0,0,0];
  private burnMask=0;
  private spread=0;

  reset(){this.life=undefined;}

  update(row:DamageRow):number {
    const hit=this.life===row.life && row.hp>0 && row.hp<this.hp && !row.graze;
    const mask=row.fire?.mask??0;
    // server/fire.mjs adds one point per burning wing every 200 ms
    // after 12 seconds. Ignore even multiple ticks in a delayed snapshot.
    const spread=Math.max(0,Math.floor((Math.round((row.fire?.age??0)*1000)-12000)/200));
    let part=-1, largest=0;
    for(let i=0;i<6;i++){
      const value=i<3 ? row.surfaces?.[i]??0 : i===3 ? Number(!!row.leak) : row.engines?.[i-4]??0;
      let increase=value-this.sections[i];
      this.sections[i]=value;
      if(!hit || increase<=0)continue;
      if(i<2 && ((mask|this.burnMask)&(1<<i))){
        // On extinction the last fire clock is unavailable.
        if(!mask)continue;
        increase-=Math.max(0,spread-this.spread);
      }
      if(increase>largest){largest=increase;part=i;}
    }
    this.life=row.life;
    this.hp=row.hp;
    this.burnMask=mask;
    this.spread=spread;
    return part;
  }
}

/** Aircraft-local metres. The protocol conveys a section, not an exact hole. */
export function damagePoint(model:string,part:number,out:Vector3):Vector3 {
  if(part>=0 && part<=2){
    const mounts=scarMounts(model);
    // Middle Catalina wing panel, inboard fighter panel, or tailplane.
    const index=part===2 ? mounts.length-2 : (mounts.length===8 ? 2 : 0)+part;
    return out.fromArray(mounts[index].position);
  }
  const side=part===4 ? -1 : 1;
  if(model==='mitchell')return part===3 ? out.set(0,-.8,0) : out.set(side*3.45,.14,-3.3);
  if(model==='mustang' || model==='corsair' || model==='zero' || model==='spitfire' || model==='cessna'){
    if(part===3)return out.set(0,-.5,0);
    return out.set(0,.2,model==='cessna' ? -2.2 : model==='mustang' || model==='corsair' ? -3.4 : -3);
  }
  return part===3 ? out.set(0,-1.9,-1.5) : out.set(side*3.9,3.24,-3.15);
}
