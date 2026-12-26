import type * as T from 'three';
import {prepareTasmanCoast} from '../graphics/TasmanCoast.ts';
import {createMilfordAirport,updateMilfordWindsocks} from '../graphics/MilfordAirport.ts';
import {createMilfordMist} from '../graphics/MilfordMist.ts';
import {createMilfordCruises} from '../graphics/MilfordCruises.ts';
import {createMilfordLandscape} from '../graphics/MilfordLandscape.ts';
import {milfordColor,milfordSurface} from '../graphics/MilfordSurface.ts';
import {paintAlpineChart} from './AlpineChart.ts';
import {createAlpineTiles} from './AlpineTiles.ts';
import {SceneryContacts} from './SceneryContacts.ts';
import {milfordGrid,milfordHeight} from './MilfordGrid.ts';

let grid:Float32Array;
let loading:Promise<void>|undefined;
export let milfordShore:Uint8Array|undefined;
export let milfordRelief:Uint8Array|undefined;

// Keep only CPU data between flights. A failed request can be retried.
export function loadMilford(){
  if(grid)return Promise.resolve();
  return loading??=fetch(new URL('milford.bin',document.baseURI)).then(async response=>{
    if(!response.ok)throw Error('Milford Sound terrain unavailable');
    const next=milfordGrid(new Int16Array(await response.arrayBuffer()));
    milfordShore=prepareTasmanCoast(Int16Array.from(next,h=>h>0?Math.max(1,h):0),false);
    milfordRelief=Uint8Array.from(next,h=>Math.min(255,Math.max(0,Math.round(h/10))));
    grid=next;
  }).finally(()=>{loading=undefined;});
}

export class Milford {
  readonly contacts=new SceneryContacts();
  readonly chart:HTMLCanvasElement;
  readonly height=(x:number,z:number)=>milfordHeight(grid,x,z);
  private readonly lights:T.Group;
  private readonly updateTiles:(x:number,z:number)=>void;
  private readonly updateValley:ReturnType<typeof createMilfordLandscape>;
  private readonly updateMist:ReturnType<typeof createMilfordMist>;
  private readonly updateBoats:ReturnType<typeof createMilfordCruises>;
  constructor(scene:T.Scene,detailed:boolean,sun:T.Vector3){
    const {chart,rgb}=paintAlpineChart(grid,false,milfordColor);
    this.chart=chart;
    this.lights=createMilfordAirport(scene,this.contacts,detailed);
    this.updateMist=createMilfordMist(scene,detailed);
    this.updateBoats=createMilfordCruises(scene,detailed);
    this.updateValley=createMilfordLandscape(scene,this.height,detailed);
    this.updateTiles=createAlpineTiles(scene,grid,rgb,milfordSurface(detailed,milfordRelief!,sun),detailed);
  }
  update(night:boolean,windX:number,windZ:number,time:number,pilot:T.Vector3,cover=.25){
    this.lights.visible=night;
    updateMilfordWindsocks(this.lights,windX,windZ,time);
    this.updateTiles(pilot.x,pilot.z);
    this.updateValley(time,night,pilot);
    this.updateBoats(time,night);
    this.updateMist(time,windX,windZ,cover,night);
  }
}
