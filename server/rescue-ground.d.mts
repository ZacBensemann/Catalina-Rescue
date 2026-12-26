export function setTasmanGround(world:{height(x:number,z:number):number|null}|undefined):void;
export function setQueenstownGround(world:{height(x:number,z:number):number|null}|undefined):void;
export function setWanakaGround(world:{height(x:number,z:number):number|null,waterLevel(x:number,z:number):number}|undefined):void;
export function rescueWaterLevel(map:string,x:number,z:number):number;
export function rescueGround(map:string,x:number,z:number):number;
export function primeIsland(map:string,seed:number,vertices:ArrayLike<number>):number|undefined;
export function islandSampler(map:string,seed:number):((x:number,z:number)=>number)|undefined;
