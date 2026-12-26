import {stoneAt} from '../graphics/NatureArch.ts';
import {blend, type Fix, type Passage} from './NatureRoutes.ts';

export type RaceRow={
  id:string,name:string,gates:number,ms:number,penalty:number,
  state:'racing'|'finished'|'out',distance:number
};
export type RaceFrame={elapsed:number,limit:number,rows:RaceRow[],done:boolean};

type Pilot={
  row:RaceRow,
  lastCross?:Fix,
  missingSince?:number,
  lastCrash:number
};

const delay=2500,lead=400,disconnect=5000,finishWindow=30000,receiptGrace=900;
const unknownDistance=99999;
const finite=(p:Fix)=>p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const distance=(a:Fix,b:Fix)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);
const rank={finished:0,racing:1,out:2};
function compare(a:RaceRow,b:RaceRow){
  if(a.state!==b.state)return rank[a.state]-rank[b.state];
  if(a.state==='finished')return (a.ms+a.penalty)-(b.ms+b.penalty);
  return b.gates-a.gates || a.distance-b.distance;
}

/** Host clock and reported crossing times share the start signal as zero.
 * Penalties affect classification only, never gate validation or timeouts. */
export class CanyonRound{
  private readonly gates:Passage[];
  private readonly pilots=new Map<string,Pilot>();
  private limit:number;
  private elapsed=-Infinity;
  private done=false;

  constructor(gates:Passage[],pilots:{id:string,name:string}[],limitMs:number){
    this.gates=gates;
    this.limit=Math.round(limitMs);
    for(const {id,name} of pilots){
      this.pilots.set(id,{lastCrash:-Infinity,row:{
        id,name,gates:0,ms:0,penalty:0,state:'racing',distance:unknownDistance
      }});
    }
  }

  step(elapsedMs:number,connectedIds:Set<string>):RaceFrame{
    if(!this.done && Number.isFinite(elapsedMs)){
      // Continue the referee clock while the public race clock stays at zero
      // remaining. Only crossings timestamped within the race may still score.
      this.elapsed=Math.max(this.elapsed,Math.round(elapsedMs));
      this.done=true;
      for(const p of this.pilots.values()){
        if(p.row.state!=='racing')continue;
        // Always give clients the full reconnect window after the start.
        if(connectedIds.has(p.row.id))p.missingSince=undefined;
        else p.missingSince??=Math.max(0,this.elapsed);
        if(this.elapsed>=this.limit+receiptGrace ||
           (p.missingSince!==undefined && this.elapsed-p.missingSince>=disconnect)){
          p.row.state='out';
        }else this.done=false;
      }
    }
    // Fresh rows keep already-published snapshots immutable. Stable ties use
    // the original lobby order, independent of packet arrival order.
    const rows=Array.from(this.pilots.values(),p=>({...p.row})).sort(compare);
    return {elapsed:Number.isFinite(this.elapsed)?Math.min(this.elapsed,this.limit):0,limit:this.limit,rows,done:this.done};
  }

  pose(id:string,p:Fix):void{
    const row=this.pilots.get(id)?.row;
    if(row?.state!=='racing' || !finite(p))return;
    row.distance=Math.min(unknownDistance,Math.round(distance(p,this.gates[row.gates])));
  }

  private current(id:string,index:number){
    const p=this.pilots.get(id);
    if(!p || this.done || this.elapsed<0 || p.row.state!=='racing' ||
       p.row.gates!==index || !this.gates[index])return;
    return p;
  }

  cross(id:string,index:number,before:Fix,after:Fix,ms:number):boolean{
    const p=this.current(id,index);
    if(!p || !Number.isFinite(ms) || ms>this.limit || ms<this.elapsed-delay ||
       ms>this.elapsed+lead || !finite(before) || !finite(after) || distance(before,after)>60)return false;
    const g=this.gates[index];
    const a=(before.x-g.x)*g.nx+(before.z-g.z)*g.nz;
    const b=(after.x-g.x)*g.nx+(after.z-g.z)*g.nz;
    if(!(a<0 && b>=0))return false;
    const t=a/(a-b);
    const hit={x:blend(before.x,after.x,t),y:blend(before.y,after.y,t),z:blend(before.z,after.z,t)};
    const dx=(hit.x-g.x)*g.nz-(hit.z-g.z)*g.nx;
    if(!(hit.y>3 && hit.y<stoneAt(g,dx,index)))return false;
    // The spawn varies by seat. Once the first gate fixes a position, even a
    // straight dive between two valid crossings must stay below 150 m/s.
    const row=p.row;
    const minimum=p.lastCross?Math.max(1,distance(p.lastCross,hit)*1000/150):1000;
    if(ms-row.ms<minimum)return false;
    p.lastCross=hit;
    row.ms=Math.round(ms);
    row.gates++;
    if(row.gates===this.gates.length){
      row.state='finished';
      row.distance=0;
      this.limit=Math.min(this.limit,row.ms+finishWindow);
    }else this.pose(id,hit);
    return true;
  }

  crash(id:string,index:number):void{
    const p=this.current(id,index);
    if(!p || this.elapsed>=this.limit || this.elapsed-p.lastCrash<1000)return;
    p.lastCrash=this.elapsed;
    p.row.penalty+=5000;
  }
}
