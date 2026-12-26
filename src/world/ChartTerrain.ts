import {islandSampler} from '../../server/rescue-ground.mjs';
import type {PacificMap,pacificMaps} from './PacificMaps.ts';

type Island=(typeof pacificMaps)['lagoon']['islands'][number];
export const reliefSize=96;
const cache=new Map<(x:number,z:number)=>number,Float32Array>();

/** Elevations in metres, north-west cell first, across a square 2.2 radii
 * wide. The dispatch and flight charts share these read-only samples. */
export function reliefFor(map:PacificMap,island:Island):Float32Array{
  const sample=islandSampler(map,island.seed);
  if(!sample)throw new RangeError('Unknown island for '+map);
  const cached=cache.get(sample);
  if(cached)return cached;
  const heights=new Float32Array(reliefSize*reliefSize);
  const step=island.r*2.2/reliefSize;
  for(let row=0,i=0;row<reliefSize;row++){
    const z=island.z+(row+.5-reliefSize/2)*step;
    for(let col=0;col<reliefSize;col++){
      const x=island.x+(col+.5-reliefSize/2)*step;
      heights[i++]=sample(x,z);
    }
  }
  cache.set(sample,heights);
  return heights;
}
