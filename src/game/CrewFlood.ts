export type CrewFloodStatus={
  water:number;
  phase:'air'|'slow'|'idle'|'ready'|'pumping'|'sealed'|'sunk';
  seconds:number;
};

// The arena uses metres/second for planing. The crew instruments use knots.
const planingKnots=15*1.94384;
const epsilon=1e-9;
const countdown=(seconds:number)=>Math.max(0,Math.ceil(seconds-epsilon));

/** One hull per sortie. A dry bilge does not close an unrepaired breach. */
export class CrewFlood {
  private phase?:CrewFloodStatus['phase'];
  private water=0;
  private remaining=0;
  private held=false;

  breach():void{
    if(this.phase && this.phase!=='sealed')return;
    this.phase='air';
    this.remaining=0;
    this.water=0;
  }

  step(dt:number,wet:boolean,speedKnots:number,upright:boolean,idle:boolean,repair:boolean):void{
    if(!Number.isFinite(dt) || dt<=0)return;
    const tap=repair && !this.held;
    this.held=repair;
    if(!this.phase || this.phase==='sunk')return;
    if(this.phase==='sealed'){
      this.remaining-=dt;
      if(this.remaining<=epsilon)this.phase=undefined;
      return;
    }

    const speed=Math.abs(speedKnots);
    const settled=wet && upright && speed<15;
    if(settled && idle && (tap || this.phase==='pumping')){
      if(this.phase!=='pumping')this.remaining=8;
      this.phase='pumping';
      this.water=Math.max(0,this.water-10*dt);
      this.remaining-=dt;
      if(this.remaining<=epsilon){
        this.water=0;
        // Carry excess time into the three-second confirmation.
        this.remaining+=3;
        this.phase=this.remaining>epsilon?'sealed':undefined;
      }
      return;
    }

    // Breaking the mooring cancels the repair. Water already pumped out
    // stays out, but the crew needs another full interval to seal the hull.
    this.phase=!wet?'air':!settled?'slow':!idle?'idle':'ready';
    const rate=!wet?-1:speed>planingKnots?2:5;
    this.water=Math.max(0,this.water+rate*dt);
    if(this.water>=100-epsilon){
      this.phase='sunk';
      this.water=100;
    }
    this.remaining=wet?(100-this.water)/rate:0;
  }

  get status():CrewFloodStatus|undefined{
    if(!this.phase)return;
    return {phase:this.phase,water:Math.round(this.water*1000)/1000,seconds:countdown(this.remaining)};
  }
}
