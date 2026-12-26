export const wanakaCourse:number;
export function wanakaStrip(x:number,z:number):{cross:number,along:number,sealed:boolean,grass:boolean};
export function wanakaGrid(raw:Int16Array):Float32Array;
export function hasHaweaVertex(grid:Float32Array,index:number):boolean;
export function wanakaHeight(grid:Float32Array,x:number,z:number):number|null;
export function haweaLevel(grid:Float32Array,x:number,z:number):number;
export function wanakaFloor(grid:Float32Array,x:number,z:number):number|null;
