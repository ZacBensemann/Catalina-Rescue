import type {EnemyHudTarget} from '../types';

export const lockRange=3000;

/** Retain the current solution while angular separation is small. Never
 * smooth the intercept itself, which would make the gun lag the aircraft. */
export function leadCost(error:number,incumbent:boolean){
  return incumbent ? error*.84-5 : error;
}

export class TargetLock {
  private next?:string;
  private best=Infinity;
  private bestRange=Infinity;
  private lead?:string;
  id?:string;
  marked?:EnemyHudTarget;

  reset(){
    this.id=undefined;
    this.begin();
  }

  toggle(){
    this.id=this.id ? undefined : this.lead??this.next;
  }

  begin(){
    this.marked=undefined;
    this.best=this.bestRange=Infinity;
    this.next=this.lead=undefined;
  }

  track(en:EnemyHudTarget){
    if(en.id===this.id && en.kind==='fighter' && en.hpRatio>0 && en.distance<=lockRange)this.marked=en;
  }

  consider(en:EnemyHudTarget,dx:number,dy:number){
    if(en.kind!=='fighter' || !en.inFront || !(en.hpRatio>0 && en.distance<=lockRange))return;
    const cost=dx*dx+dy*dy;
    if(cost<this.best || (cost===this.best && cost<Infinity && en.distance<this.bestRange)){
      this.best=cost;
      this.bestRange=en.distance;
      this.next=en.id;
    }
  }

  finish(lead?:EnemyHudTarget){
    if(!this.marked)this.id=undefined;
    if(lead?.kind==='fighter' && lead.inFront && lead.hpRatio>0 && lead.distance<=lockRange)this.lead=lead.id;
  }
}
