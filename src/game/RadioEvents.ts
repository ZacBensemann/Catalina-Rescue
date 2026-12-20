import type {Vector3} from 'three';
import type {EnemyHudTarget} from '../types';
import type {Arena} from './Arena';

/** Compare observed counters, never guessed hits from the local gun trigger.
 * Start with a fresh baseline after pause, respawn or a live crew transmission. */
export class RadioEvents {
  private hp?:number;
  private kills=0;
  private alliedDeaths=new Map<string,number>();
  private pursued=false;
  private ahead=false;

  update(arena:Arena|undefined,hull:number,personalKills:number,pursued:boolean,
         targets:EnemyHudTarget[],position:Vector3,forward:Vector3){
    const own=arena?.own;
    const hp=own?.hp??hull, kills=own?.kills??personalKills;
    const kill=this.hp!==undefined && kills>this.kills;
    const hit=this.hp!==undefined && hp<this.hp-.001;
    this.hp=hp;
    this.kills=kills;
    let loss=false;
    if(arena && own?.team){
      for(const row of arena.state.rows){
        if(row.id===own.id || row.team!==own.team)continue;
        const previous=this.alliedDeaths.get(row.id);
        if(previous===row.deaths)continue;
        if(previous!==undefined && row.deaths>previous)loss=true;
        this.alliedDeaths.set(row.id,row.deaths);
      }
    }
    // Measure against the airframe, not the camera when looking sideways.
    let ahead=false;
    for(const t of targets){
      if(t.kind!=='fighter' || !t.inFront || t.hpRatio<=0 || t.distance>700)continue;
      const x=t.x-position.x,y=t.y-position.y,z=t.z-position.z;
      const dot=x*forward.x+y*forward.y+z*forward.z;
      if(dot>0 && dot*dot>(this.ahead ? .88 : .96)*(x*x+y*y+z*z)){ahead=true;break;}
    }
    const six=pursued && !this.pursued, tracking=ahead && !this.ahead;
    this.pursued=pursued;
    this.ahead=ahead;
    return kill?'kill':hit?'hit':six?'six':loss?'loss':tracking?'tracking':undefined;
  }
}
