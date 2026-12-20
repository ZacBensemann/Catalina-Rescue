type HighlandIsland={x:number,z:number,r:number,h:number,seed:number};
export const highlands:Record<'fjord'|'rift',HighlandIsland[]>;
export function highlandHeight(map:'fjord'|'rift',island:HighlandIsland,lx:number,lz:number):number;
