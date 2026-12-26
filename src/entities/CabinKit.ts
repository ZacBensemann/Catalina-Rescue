type Point=[number,number,number];

/** Static, vertex-coloured fittings stamped into the existing cockpit mesh. */
export interface CabinKit {
  box(x:number,y:number,z:number,w:number,h:number,d:number,tint:number):void;
  rod(from:Point,to:Point,r:number,tint:number):void;
}
