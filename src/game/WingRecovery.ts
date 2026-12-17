// Count only time flown by the lead. Pauses and network stalls cost no seconds.
export class WingRecovery {
  private due?:number;
  seconds?:number;

  update(time:number,state:'playing'|'defeat'|'victory'){
    if(state!=='playing'){
      this.seconds=this.due=undefined;
      return state;
    }
    this.due??=time+6;
    this.seconds=Math.ceil(this.due-time);
    if(this.seconds>0)return 'waiting';
    this.seconds=this.due=undefined;
    return 'rejoin';
  }
}
