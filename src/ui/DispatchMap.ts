import {courses, start} from '../game/LagoonCircuit.ts';
import {pacificMaps, type PacificMap} from '../world/PacificMaps.ts';
import {reliefFor,reliefSize} from '../world/ChartTerrain.ts';
export {reliefFor,reliefSize};

import {islandArt,side} from './ChartArt.ts';
declare const __CHART_ART__:Record<PacificMap,string[]> | undefined;

type Deck={x:number,z:number,reverse?:boolean};

// One chart unit is 1% of the dial. Leave room for the compass even around
// the outer gates of Reef Run and the distant volcanoes of Storm Reach.
export function drawDispatchMap(svg:SVGSVGElement, id:PacificMap, circuit=false, carrier?:Deck, teamCarriers?:{red:Deck,blue:Deck}){
  const islands=pacificMaps[id].islands;
  const launch=teamCarriers?.red??carrier??start;
  const route=circuit ? [[launch.x,start.y,launch.z],...courses[id].points] : [];
  const centreZ=id==='reach' ? -300 : -240;
  const ships=teamCarriers ? [teamCarriers.red,teamCarriers.blue] : carrier ? [carrier] : [];
  const extent=Math.max(
    ...ships.map(ship=>Math.hypot(ship.x,ship.z-centreZ)*42/36),
    ...islands.map(({x,z,r})=>Math.hypot(x,z-centreZ)+r),
    ...route.map(([x,,z])=>Math.hypot(x,z-centreZ))
  );
  const scale=42/extent;
  const point=(x:number,y:number)=>x.toFixed(2)+','+y.toFixed(2);
  const ticks=Array.from({length:36},(_,i)=>{
    const length=i%9===0 ? 5 : i%3===0 ? 3 : 1.5;
    return `<path transform="rotate(${i*10})" d="M0 -48v${length}"/>`;
  }).join('');
  const land=islands.map((island,index)=>{
    const {x,z,r}=island;
    return `<g transform="translate(${point(x*scale,(z-centreZ)*scale)}) scale(${(r*1.1*scale/side).toFixed(5)})">
      ${typeof __CHART_ART__==='undefined'?islandArt(id,island):__CHART_ART__[id][index]}
    </g>`;
  }).join('');
  const points=route.map(([x,,z])=>point(x*scale,(z-centreZ)*scale)).join(' ');
  const origin=point(launch.x*scale,(launch.z-centreZ)*scale);
  const markers=ships.map(({x,z,reverse},i)=>{
    const color=teamCarriers ? (i===0 ? '#ff8080' : '#6cdcff') : '#89f1dc';
    return `<g aria-label="CV-${47+i}" transform="translate(${point(x*scale,(z-centreZ)*scale)})${reverse?" rotate(180)":""}">
      <title>CV-${47+i} · ${reverse?"Southbound":"Northbound"} launch</title>
      <path d="M0 -5L2.4 -3V4.5H-2.4V-3Z" fill="#143648" stroke="${color}" stroke-width=".9"/>
      <path d="M0 -2.5V3M2.6 -1H3.5V1H2.6" stroke="#fff6d9" stroke-width="1"/>
    </g>`;
  }).join('');
  svg.setAttribute('viewBox','-50 -50 100 100');
  // All coordinates come from bundled level data.
  svg.innerHTML=`<g stroke="none" fill="none" stroke-width="0" stroke-linejoin="round">
    <rect x="-50" y="-50" width="100" height="100" rx="50" fill="#092637"/>
    <path d="M0 -39a39 39 0 1 1 0 78a39 39 0 1 1 0 -78" fill="#0c394c"/>
    <path d="M-44 0H44M0 -44V44M-39 -20H39M-39 20H39M-20 -39V39M20 -39V39"
      stroke="#71b2c8" stroke-width=".65" opacity=".35"/>
    ${land}
    ${circuit ? `<polyline points="${points}" stroke="#ffce6c" stroke-width="2" stroke-linecap="round"/>` : ''}
    ${ships.length ? markers : circuit ? `<path transform="translate(${origin})" d="M0 -3L2.5 2H-2.5Z" fill="#fff6d9"/>` : ''}
    <g stroke="#e2b66b" stroke-width="1.15">${ticks}</g>
    <path d="M0 -49L3 -42L0 -43L-3 -42Z" fill="#ffdb8c"/>
  </g>`;
}
