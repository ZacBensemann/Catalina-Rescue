/** Minimal in-process transport used by the browser's offline pilot. */
export type ArenaClient={
  id:string;
  name:string;
  ready:boolean;
  seat:string;
  sendRawText:(wire:string)=>void;
  sendJson:(error:{message:string})=>void;
};
export type ArenaRoom={
  local?:boolean;
  localBoost?:boolean;
  hostId:string;
  players:Map<string,ArenaClient>;
  arena?:unknown;
};
export function arenaEvent(room:ArenaRoom,client:ArenaClient,kind:string,data:object,now?:number):boolean;
export function tickArena(room:ArenaRoom,now?:number):void;
