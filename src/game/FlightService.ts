import type {AwardId,ServiceRecord} from './ServiceRecord.ts';

type Sample={
  altitude:number,clearance:number,speed:number,
  contact:'runway'|'water'|'deck'|'air'|'taxi',
  disabled:boolean,idle:boolean,wing:number,storm:number
};

type Pilot={id:string,team?:string,hp:number,deaths:number};
export function soleSurvivor(pilot:Pilot,rows:readonly Pilot[]){
  if(!pilot.team || pilot.hp<=0)return false;
  const others=rows.filter(p=>p.id!==pilot.id&&p.team===pilot.team);
  return others.length>0 && others.every(p=>p.hp<=0 && p.deaths>0);
}

/** One accumulator per log entry. Integrate speed rather than differences in
 * world coordinates so joins, teleports and replacement planes add no miles. */
export class FlightService{
  private awards=new Set<AwardId>();
  private low=0;
  private landings=0;
  private peak=0;
  private airborne=0;
  private idle=0;
  private wing=0;
  private stormDistance=0;
  private inStorm=false;
  private onDeck=false;

  interrupt(){
    this.airborne=this.idle=this.wing=this.stormDistance=0;
    this.inStorm=this.onDeck=false;
  }

  sample(dt:number,s:Sample){
    if(!(dt>0 && dt<=.25 && Number.isFinite(s.altitude) && Number.isFinite(s.speed)))return;
    const flying=s.contact==='air' && s.speed>=12 && s.clearance>0;
    if(flying){
      const distance=s.speed*dt;
      this.peak=Math.max(this.peak,s.altitude);
      if(s.clearance<30)this.low+=distance;
      if(s.clearance>=8)this.airborne+=dt;
      this.idle=s.idle?this.idle+dt:0;
      this.wing=s.wing>=50?this.wing+dt:0;
      if(this.wing>=30-1e-6)this.awards.add('wing');
      // Hysteresis avoids turning a fluctuating edge into repeated entries.
      if(s.storm>=.7)this.inStorm=true;
      if(this.inStorm && s.storm<.35){
        if(this.stormDistance>=1000)this.awards.add('storm');
        this.inStorm=false;
        this.stormDistance=0;
      }
      if(this.inStorm)this.stormDistance+=distance;
    }else if(s.contact!=='air'){
      // A scoop or wave strike is not a water landing. Wait for the hull
      // to settle at taxi speed, retaining the approach through short skips.
      if(s.contact==='water' && s.speed>8){
        this.wing=this.stormDistance=0;
        this.inStorm=false;
        if(!s.idle)this.idle=0;
        return;
      }
      const deck=s.contact==='deck';
      if(deck && !this.onDeck){
        this.awards.add('deck');
        this.landings++;
      }else if(!deck && s.contact!=='taxi' && this.airborne>=1-1e-6){
        this.landings++;
        if(s.disabled)this.awards.add('prayer');
        if(this.idle>=10-1e-6)this.awards.add('glide');
      }
      this.interrupt();
      this.onDeck=deck;
    }
  }

  finish(context:{emergency:boolean,humanRescue:boolean,fullCrew:boolean,survivor:boolean}):ServiceRecord|undefined{
    if(context.emergency)this.awards.add('ditch');
    if(context.humanRescue)this.awards.add('guardian');
    if(context.fullCrew)this.awards.add('crew');
    if(context.survivor)this.awards.add('survivor');
    const record:ServiceRecord={};
    if(this.awards.size)record.awards=[...this.awards];
    if(this.landings)record.landings=this.landings;
    if(this.low>=1)record.lowMetres=Math.floor(this.low);
    if(this.peak>=1)record.peakMetres=Math.min(100000,Math.floor(this.peak));
    return Object.keys(record).length?record:undefined;
  }
}
