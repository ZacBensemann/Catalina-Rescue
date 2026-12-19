/** The lead's hold is independent of the wingman's own pause/menu. */
export class FormationHold {
  private lead = '';
  private paused = false;
  private received = -Infinity;

  clear(){
    this.lead='';
    this.paused=false;
    this.received=-Infinity;
  }

  announce(mode:unknown, paused:unknown){
    if(typeof mode!=='string'||typeof paused!=='boolean')return;
    if(mode!==this.lead || paused)this.received=-Infinity;
    this.lead=mode;
    this.paused=paused;
  }

  snapshot(mode:unknown,now:number){
    if(typeof mode!=='string')return;
    this.lead=mode;
    this.paused=false;
    this.received=now;
  }

  message(mode:string,now:number){
    if(this.lead==='free' || this.lead==='dogfight'){
      if(this.lead!==mode)return 'Choose '+(this.lead==='free'?'Free Flight':'Dogfight')+' in the lobby to join the lead';
      if(this.paused)return 'Lead paused the flight';
      // Allow brief packet stalls, then hold instead of flying past frozen traffic.
      if(now-this.received<800)return '';
    }
    if(this.lead==='other')return 'Waiting for the lead to choose Dogfight or Free Flight';
    return 'Waiting for the lead aircraft';
  }
}
