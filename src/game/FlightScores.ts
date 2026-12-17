export type FlightScore = {id:string, name:string, kills:number, assists:number};
export const escortsId='ai-escorts';

// Credit the firing aircraft, including its crew. Only the referee records hits.
export class FlightScores {
  private aircraft=new Map<string,FlightScore>();
  private contributors=new Map<string,Set<string>>();
  private downed=new Set<string>();
  rows:FlightScore[]=[];

  register(id:string,name:string){
    if(this.aircraft.has(id))return;
    const row={id,name,kills:0,assists:0};
    this.aircraft.set(id,row);
    this.rows.push(row);
  }

  hit(enemy:string,id:string,destroyed:boolean){
    if(this.downed.has(enemy) || !this.aircraft.has(id))return;
    const contributors=this.contributors.get(enemy) ?? new Set<string>();
    contributors.add(id);
    if(!destroyed){
      this.contributors.set(enemy,contributors);
      return;
    }
    this.downed.add(enemy);
    this.contributors.delete(enemy);
    for(const pilot of contributors){
      const row=this.aircraft.get(pilot)!;
      if(pilot===id)row.kills++;
      else row.assists++;
    }
    this.rows.sort((a,b)=>b.kills-a.kills || b.assists-a.assists);
  }

  // Rebuild from complete snapshots, including on late joins and missed packets.
  sync(raw:unknown){
    if(!Array.isArray(raw))return;
    this.rows=[];
    for(const row of raw.slice(0,32)){
      if(typeof row?.id!=='string' || typeof row.name!=='string' ||
        !Number.isSafeInteger(row.kills) || !Number.isSafeInteger(row.assists) ||
        row.kills<0 || row.assists<0)continue;
      this.rows.push({id:row.id,name:row.name.slice(0,20),kills:row.kills,assists:row.assists});
    }
  }
}
