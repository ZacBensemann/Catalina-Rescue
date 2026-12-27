import type {Passage} from './NatureRoutes.ts';
import {stoneAt} from '../graphics/NatureArch.ts';

export const gateHalfHeight=(g:Passage)=>Math.min(g.y*.75,42);

// Use the same crossing envelope on the pilot and referee. Bank angle
// earns style points in solo runs and never disqualifies a race crossing.
export function inCanyonGate(g:Passage,index:number,dx:number,y:number){
  if(!(y>3 && Math.abs(dx)<g.radius))return false;
  return g.maneuver ? Math.abs(y-g.y)<gateHalfHeight(g) : y<stoneAt(g,dx,index);
}
