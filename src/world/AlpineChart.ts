import {Color} from 'three';
import type {alpineColor} from '../graphics/AlpineSurface.ts';
import {queenstownGrid} from './QueenstownGrid.ts';
import {hasHaweaVertex,wanakaGrid} from './WanakaGrid.ts';
import {milfordGrid} from './MilfordGrid.ts';

// Share the original raster request across Ops, preflight and the pilot.
// Preparing the coastline and building 3D scenery remain pilot-only work.
const grids=new Map<string,Promise<Float32Array>>();
const charts=new WeakMap<Float32Array,HTMLCanvasElement>();
export function loadAlpineGrid(wanaka:boolean,milford=false){
  const file=milford?'milford.bin':wanaka?'wanaka.bin':'queenstown.bin';
  const cached=grids.get(file);
  if(cached)return cached;
  const request=fetch(new URL(file,document.baseURI)).then(async response=>{
    if(!response.ok)throw Error((milford?'Milford Sound':wanaka?'Wānaka':'Queenstown')+' terrain unavailable');
    const raw=new Int16Array(await response.arrayBuffer());
    return milford?milfordGrid(raw):wanaka?wanakaGrid(raw):queenstownGrid(raw);
  }).catch(error=>{
    grids.delete(file);
    throw error;
  });
  grids.set(file,request);
  return request;
}

// The pilot gets mesh tints and shaded relief in one pass. Ops only needs
// the canvas and skips both the 5.5 MiB colour array and the tint shader.
export function paintAlpineChart(grid:Float32Array,wanaka:boolean,tint:typeof alpineColor):{chart:HTMLCanvasElement,rgb:Float32Array};
export function paintAlpineChart(grid:Float32Array,wanaka:boolean):{chart:HTMLCanvasElement};
export function paintAlpineChart(grid:Float32Array,wanaka:boolean,tint?:typeof alpineColor):
    {chart:HTMLCanvasElement,rgb?:Float32Array}{
  const cached=charts.get(grid);
  if(cached && !tint)return {chart:cached};
  const chart=cached??document.createElement('canvas');
  const ctx=cached?null:chart.getContext('2d');
  if(!cached){
    if(!ctx)throw Error('Alpine chart unavailable');
    chart.width=601;chart.height=801;
  }
  const pixels=ctx?.createImageData(601,801);
  const rgb=tint?new Float32Array(grid.length*3):undefined;
  const color=tint?new Color():undefined;
  for(let j=0;j<=800;j++)for(let i=0;i<=600;i++){
    const k=i+j*601,h=grid[k];
    const dx=grid[i<600?k+1:k]-grid[i?k-1:k];
    const dz=grid[j<800?k+601:k]-grid[j?k-601:k];
    if(tint && rgb && color){
      const length=Math.sqrt(dx*dx+dz*dz);
      tint(color,i*80-24000,j*80-40000,h,length/160,dz/Math.max(1,length));
      color.toArray(rgb,k*3);
    }
    if(!pixels)continue;
    const shade=Math.min(47,Math.max(-55,(dx+dz)*.34));
    const band=Math.floor(h/200)*.1;
    const p=4*k;
    const upper=wanaka && hasHaweaVertex(grid,k);
    pixels.data[p]=upper?21:h<0?17:74+band*119+shade;
    pixels.data[p+1]=upper?115:h<0?85:115+band*68+shade;
    pixels.data[p+2]=upper?134:h<0?114:80+band*100+shade;
    pixels.data[p+3]=255;
  }
  if(ctx && pixels){
    ctx.putImageData(pixels,0,0);
    charts.set(grid,chart);
  }
  return {chart,rgb};
}
