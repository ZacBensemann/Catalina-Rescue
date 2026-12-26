import type {ArenaWeaponId,ArenaModelId} from '../../server/weapons.mjs';
import {arenaEvent,tickArena,type ArenaClient,type ArenaRoom} from '../../server/arena.mjs';
import type {ArenaState} from './Arena';
import type {Difficulty} from '../types';
import type {PacificMap} from '../world/PacificMaps';

export type LocalArenaOptions={
  map:PacificMap;
  tasmanArena?:boolean;
  queenstown?:boolean;
  wanaka?:boolean;
  quickPlay?:boolean;
  carrierStart?:boolean;
  manualRespawn?:boolean;
  ffaLimits?:boolean;
  model?:ArenaModelId;
  weapon?:ArenaWeaponId;
  localBoost?:boolean;
  teams:boolean;
  enemies:number;
  allies?:number;
  enemyModels?:ArenaModelId[];
  allyModels?:ArenaModelId[];
  enemySkill?:Difficulty;
  allySkill?:Difficulty;
  flags?:boolean;
  control?:boolean;
  rotating?:boolean;
  killLimit?:number;
  minutes?:number;
  collisions?:boolean;
};

const tickMs=50;

/** A single local pilot using the same referee, snapshots and AI as the relay.
 * The engine supplies elapsed simulation time, so pausing stops the round. */
export class LocalArena {
  readonly playerId='local-pilot';
  // The opening snapshot stays stable during a round. Quick Play swaps it
  // once per map so the engine can rebuild the scene around this referee.
  private opening?:ArenaState;
  get initial():ArenaState{return this.opening!;}
  readonly boost:boolean;
  private readonly pilot:ArenaClient;
  private readonly room:ArenaRoom;
  // Leave room for the referee's first pose and shot rate checks at spawn.
  private time=1000;
  private remainder=0;
  private stopped=false;

  constructor(options:LocalArenaOptions,onState:(state:ArenaState)=>void,
              onTracer:(data:{id:string,shot:number[]})=>void){
    this.pilot={
      id:this.playerId,name:'Pilot',seat:'pilot',ready:true,
      sendJson:error=>{throw new Error(error.message);},
      sendRawText:wire=>{
        if(this.stopped)return;
        // Parse the referee's wire copy so the HUD never sees live mutable rows.
        const {kind,data}=JSON.parse(wire);
        if(kind==='arenaState'){
          if(!this.opening){this.opening=data;return;}
          if(data.id!==this.opening.id)this.opening=data;
          if(data.winner && !data.quickPlay)this.stopped=true;
          onState(data);
        }else if(kind==='arenaTracer' && this.opening)onTracer(data);
      },
    };
    this.boost=options.localBoost===true;
    this.room={local:true,localBoost:this.boost,hostId:this.playerId,players:new Map([[this.playerId,this.pilot]])};
    arenaEvent(this.room,this.pilot,'arenaOpen',options,this.time);
    if(!this.opening)throw new Error('Could not start the local battle.');
  }

  send(kind:string,data:object):void{
    if(this.stopped || (kind!=='arenaPose' && kind!=='arenaShot' && kind!=='arenaCrash' &&
        kind!=='arenaSignal' && kind!=='arenaSteer' && kind!=='arenaBail' && kind!=='arenaKit' && kind!=='arenaRespawn' && kind!=='arenaOrder' && kind!=='arenaVote'))return;
    // Keep sub-tick input times so fast guns are not rounded to 50 ms slots.
    arenaEvent(this.room,this.pilot,kind,structuredClone(data),this.time+Math.floor(this.remainder));
  }

  update(dt:number):void{
    if(this.stopped || !Number.isFinite(dt) || dt<=0)return;
    this.remainder+=Math.min(dt,.25)*1000;
    const opening=this.opening;
    while(!this.stopped && this.remainder+1e-8>=tickMs){
      this.remainder=Math.max(0,this.remainder-tickMs);
      this.time+=tickMs;
      tickArena(this.room,this.time);
      // Don't advance a fresh round until the pilot has loaded its map.
      if(this.opening!==opening){this.remainder=0;break;}
    }
  }

  dispose():void{
    this.stopped=true;
    this.room.players.clear();
    this.room.arena=undefined;
  }
}
