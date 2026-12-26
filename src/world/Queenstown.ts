import * as T from 'three';
import {prepareTasmanCoast} from '../graphics/TasmanCoast.ts';
import {createQueenstownAirport} from '../graphics/QueenstownAirport.ts';
import {createQueenstownForest} from '../graphics/QueenstownForest.ts';
import {createQueenstownDistrict} from '../graphics/QueenstownDistrict.ts';
import {alpineColor,alpineSurface} from '../graphics/AlpineSurface.ts';
import {createAlpineTiles} from './AlpineTiles.ts';
import {SceneryContacts} from './SceneryContacts.ts';
import {queenstownGrid,queenstownHeight} from './QueenstownGrid.ts';

let grid:Float32Array;
let loading:Promise<void>|undefined;
export let lakeShore:Uint8Array|undefined;

export const queenstownReady=()=>!!grid;
export const alpineGround={height:(x:number,z:number)=>queenstownHeight(grid,x,z)};
export function loadQueenstown(){
  if(grid)return Promise.resolve();
  return loading??=fetch(new URL('queenstown.bin',document.baseURI)).then(async response=>{
    if(!response.ok)throw Error('Queenstown terrain unavailable');
    const raw=new Int16Array(await response.arrayBuffer());
    const next=queenstownGrid(raw);
    lakeShore=prepareTasmanCoast(Int16Array.from(next,h=>h>0?Math.max(1,h):0),false);
    grid=next;
  }).finally(()=>{loading=undefined;});
}

export class Queenstown {
  readonly contacts=new SceneryContacts();
  readonly chart=document.createElement('canvas');
  private readonly lights:T.Group;
  private readonly updateTiles:(x:number,z:number)=>void;
  constructor(scene:T.Scene,detailed:boolean){
    const chart=this.chart;
    chart.width=601;chart.height=801;
    const ctx=chart.getContext('2d')!;
    const pixels=ctx.createImageData(601,801);
    const rgb=new Float32Array(grid.length*3);
    const color=new T.Color();
    for(let j=0;j<=800;j++)for(let i=0;i<=600;i++){
      const k=i+j*601,h=grid[k];
      const dx=grid[i<600?k+1:k]-grid[i?k-1:k];
      const dz=grid[j<800?k+601:k]-grid[j?k-601:k];
      const length=Math.sqrt(dx*dx+dz*dz);
      alpineColor(color,i*80-24000,j*80-40000,h,length/160,dz/Math.max(1,length));
      color.toArray(rgb,k*3);
      const shade=T.MathUtils.clamp((dx+dz)*.34,-55,47);
      const band=Math.floor(h/200)*.1;
      const p=4*k;
      pixels.data[p]=h<0?17:74+band*119+shade;
      pixels.data[p+1]=h<0?85:115+band*68+shade;
      pixels.data[p+2]=h<0?114:80+band*100+shade;
      pixels.data[p+3]=255;
    }
    ctx.putImageData(pixels,0,0);
    this.lights=createQueenstownAirport(scene,this.contacts,detailed);
    createQueenstownForest(scene,this.height,detailed);
    const district=createQueenstownDistrict(scene,this.height,detailed);
    this.updateTiles=createAlpineTiles(scene,grid,rgb,alpineSurface(detailed,district),detailed);
  }
  readonly height=alpineGround.height;
  update(night:boolean,_windX:number,_windZ:number,_time:number,pilot:T.Vector3){
    this.lights.visible=night;
    this.updateTiles(pilot.x,pilot.z);
  }
}
