import {courses, start} from '../game/LagoonCircuit.ts';
import {pacificMaps, type PacificMap} from '../world/PacificMaps.ts';
import {highlandHeight} from '../../server/highlands.mjs';

type Island=(typeof pacificMaps)['lagoon']['islands'][number];
export const reliefSize=64;
const terrain=new WeakMap<Island,Float32Array>();

// Sample once per island. Both charts read the same north-up elevation grid,
// including a narrow margin past the coast for headlands and shallow water.
export function reliefFor(map:'fjord'|'rift',island:Island){
  let heights=terrain.get(island);
  if(!heights){
    heights=new Float32Array(reliefSize**2);
    const step=island.r*2.2/reliefSize;
    for(let i=0;i<heights.length;i++){
      const x=i%reliefSize+.5-reliefSize/2,z=Math.floor(i/reliefSize)+.5-reliefSize/2;
      heights[i]=highlandHeight(map,island,x*step,z*step);
    }
    terrain.set(island,heights);
  }
  return heights;
}

// One chart unit is 1% of the dial. Leave room for the compass even around
// the outer gates of Reef Run and the distant volcanoes of Storm Reach.
export function drawDispatchMap(svg:SVGSVGElement, id:PacificMap, circuit=false){
  const islands=pacificMaps[id].islands;
  const route=circuit ? [[start.x,start.y,start.z],...courses[id].points] : [];
  const centreZ=id==='reach' ? -300 : -240;
  const extent=Math.max(
    ...islands.map(({x,z,r})=>Math.hypot(x,z-centreZ)+r),
    ...route.map(([x,,z])=>Math.hypot(x,z-centreZ))
  );
  const scale=42/extent;
  const point=(x:number,y:number)=>x.toFixed(2)+','+y.toFixed(2);
  const ticks=Array.from({length:36},(_,i)=>{
    const length=i%9===0 ? 5 : i%3===0 ? 3 : 1.5;
    return `<path transform="rotate(${i*10})" d="M0 -48v${length}"/>`;
  }).join('');
  const land=islands.map(island=>{
    const {x,z,r,h,seed}=island;
    if(id==='fjord'||id==='rift'){
      const heights=reliefFor(id,island),cell=r*2.2*scale/reliefSize;
      // The miniature needs only the outer coastline and upper ridgeline.
      const contour=(level:number)=>Array.from({length:32},(_,i)=>{
        const dx=Math.cos(i*Math.PI/16),dz=Math.sin(i*Math.PI/16);
        for(let radius=reliefSize/2-1;radius>0;radius--){
          const u=Math.floor(reliefSize/2+radius*dx),v=Math.floor(reliefSize/2+radius*dz);
          if(heights[v*reliefSize+u]>level)return point(dx*radius*cell,dz*radius*cell);
        }
        return '0,0';
      }).join(' ');
      const shore=contour(0);
      return `<g transform="translate(${point(x*scale,(z-centreZ)*scale)})">
        <polygon points="${shore}" stroke="#227f91" stroke-width="2.4"/>
        <polygon points="${shore}" fill="#438c80" stroke="#a1ecd5" stroke-width=".75"/>
        <polygon points="${contour(h*.45)}" fill="#c2b988"/>
        <circle r="1.1" fill="#fff6d9"/>
      </g>`;
    }
    // Stylised shores keep the actual centre, relative extent and peak height.
    const edge=Array.from({length:18},(_,i)=>{
      const a=i*Math.PI/9;
      const radius=r*scale*(.89+.11*Math.cos(a*3+seed)+.09*Math.sin(a*5-seed));
      return point(Math.cos(a)*radius,Math.sin(a)*radius);
    }).join(' ');
    return `<g transform="translate(${point(x*scale,(z-centreZ)*scale)})">
      <polygon points="${edge}" stroke="#11647b" stroke-width="5"/>
      <polygon points="${edge}" stroke="#26959a" stroke-width="2.6"/>
      <polygon points="${edge}" fill="#5fa891" stroke="#b8f3cf" stroke-width=".95"/>
      <circle r="${Math.max(.8,r*scale*.42)}" fill="${h>150?'#d5dc98':'#94cd9b'}"/>
    </g>`;
  }).join('');
  const points=route.map(([x,,z])=>point(x*scale,(z-centreZ)*scale)).join(' ');
  svg.setAttribute('viewBox','-50 -50 100 100');
  // All coordinates come from bundled level data. Use paths for the compass
  // and bathymetry so there is exactly one circle per island summit.
  svg.innerHTML=`<g stroke="none" fill="none" stroke-width="0" stroke-linejoin="round">
    <rect x="-50" y="-50" width="100" height="100" rx="50" fill="#092637"/>
    <path d="M0 -39a39 39 0 1 1 0 78a39 39 0 1 1 0 -78" fill="#0c394c"/>
    <path d="M-44 0H44M0 -44V44M-39 -20H39M-39 20H39M-20 -39V39M20 -39V39"
      stroke="#71b2c8" stroke-width=".65" opacity=".35"/>
    ${land}
    ${circuit ? `<polyline points="${points}" stroke="#ffce6c" stroke-width="2" stroke-linecap="round"/>
      <path transform="translate(${point(start.x*scale,(start.z-centreZ)*scale)})" d="M0 -3L2.5 2H-2.5Z" fill="#fff6d9"/>` : ''}
    <g stroke="#e2b66b" stroke-width="1.15">${ticks}</g>
    <path d="M0 -49L3 -42L0 -43L-3 -42Z" fill="#ffdb8c"/>
  </g>`;
}
