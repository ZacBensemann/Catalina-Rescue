import type {pacificMaps,PacificMap} from '../world/PacificMaps.ts';
import {reliefFor,reliefSize} from '../world/ChartTerrain.ts';

type Island=(typeof pacificMaps)['lagoon']['islands'][number];
const thumbnail=new WeakMap<Island,string>();
// March a reduced grid to keep bays, separated spurs and submerged shelves
// without embedding the full terrain in the menu. Each point is a half-cell.
export const side=24;
const stride=2*side+3;
// NW, NE, SE, SW bits. Trace clockwise around high ground, keeping
// diagonally touching features separate. Edge indices start at north.
const segments=[[],[0,3],[1,0],[1,3],[2,1],[0,3,2,1],[2,0],[2,3],
  [3,2],[0,2],[1,0,3,2],[1,2],[3,1],[0,1],[3,0],[]];
function contour(grid:Float32Array,level:number){
  const next=new Int16Array(stride*stride);
  const offsets=[1,2+stride,1+2*stride,stride];
  for(let z=0;z<=side;z++)for(let x=0;x<=side;x++){
    const i=z*(side+2)+x,base=2*(z*stride+x);
    const edges=segments[+(grid[i]>level)+2*+(grid[i+1]>level)+
      4*+(grid[i+side+3]>level)+8*+(grid[i+side+2]>level)];
    for(let j=0;j<edges.length;j+=2)next[base+offsets[edges[j]]]=base+offsets[edges[j+1]];
  }
  let path='';
  for(let start=0;start<next.length;start++){
    if(!next[start])continue;
    let current=start,previousStep=0;
    do{
      const end=next[current];
      next[current]=0;
      if(end-current!==previousStep){
        path+=(current===start?'M':' ')+(current%stride-side-1)+','+(Math.floor(current/stride)-side-1);
      }
      previousStep=end-current;
      current=end;
    }while(current!==start);
    path+='Z';
  }
  return path;
}

export function islandArt(map:PacificMap,island:Island){
  const saved=thumbnail.get(island);
  if(saved)return saved;
  const heights=reliefFor(map,island),grid=new Float32Array((side+2)**2).fill(-Infinity);
  const step=reliefSize/side;
  let peak=0;
  for(let i=0;i<heights.length;i++)if(heights[i]>heights[peak])peak=i;
  let summit=0;
  for(let z=0;z<side;z++)for(let x=0;x<side;x++){
    const i=(z*step+step/2)*reliefSize+x*step+step/2;
    const h=(heights[i]+heights[i-1]+heights[i-reliefSize]+heights[i-reliefSize-1])*.25;
    grid[(z+1)*(side+2)+x+1]=h;
    summit=Math.max(summit,h);
  }
  const u=(peak%reliefSize+.5)*2/step-side,v=(Math.floor(peak/reliefSize)+.5)*2/step-side;
  const art=`<path d="${contour(grid,-2.5)}" fill="#207e92" stroke="#145c76" stroke-width="5"/>
    <path d="${contour(grid,0)}" fill="#4a9885" stroke="#a6f4cf" stroke-width="1.8"/>
    <path d="${contour(grid,summit*.32)}" fill="#90b66e"/>
    <path d="${contour(grid,summit*.65)}" fill="${island.h>200?'#e2bf89':'#d0d986'}"/>
    <circle cx="${u}" cy="${v}" r="2.1" fill="#fff6d9"/>`;
  thumbnail.set(island,art);
  return art;
}
