import {paintAlpineChart} from './AlpineChart.ts';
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
    const rgb=paintAlpineChart(chart,grid,alpineColor);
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
