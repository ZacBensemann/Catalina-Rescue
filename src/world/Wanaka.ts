import {loadAlpineGrid,paintAlpineChart} from './AlpineChart.ts';
import * as T from 'three';
import {prepareTasmanCoast} from '../graphics/TasmanCoast.ts';
import {createWanakaAirport,updateWanakaWindsocks} from '../graphics/WanakaAirport.ts';
import {createWanakaLandscape,createWanakaGroves,wanakaColor} from '../graphics/WanakaLandscape.ts';
import {createHaweaLake} from '../graphics/HaweaLake.ts';
import {alpineSurface} from '../graphics/AlpineSurface.ts';
import {createAlpineTiles} from './AlpineTiles.ts';
import {SceneryContacts} from './SceneryContacts.ts';
import {wanakaFloor,wanakaHeight,haweaLevel,hasHaweaVertex} from './WanakaGrid.ts';

let grid:Float32Array;
let loading:Promise<void>|undefined;
export let wanakaShore:Uint8Array|undefined;

export const wanakaReady=()=>!!grid;
export const wanakaGround={
  height:(x:number,z:number)=>wanakaFloor(grid,x,z),
  waterLevel:(x:number,z:number)=>haweaLevel(grid,x,z)
};
export function loadWanaka(){
  if(grid)return Promise.resolve();
  return loading??=loadAlpineGrid(true).then(next=>{
    wanakaShore=prepareTasmanCoast(Int16Array.from(next,h=>h>0?Math.max(1,h):0),false);
    grid=next;
  }).finally(()=>{loading=undefined;});
}

export class Wanaka {
  readonly contacts=new SceneryContacts();
  readonly chart:HTMLCanvasElement;
  private readonly lights:T.Group;
  private readonly updateTiles:(x:number,z:number)=>void;
  private readonly updateGroves:ReturnType<typeof createWanakaGroves>;
  private readonly updateLake:ReturnType<typeof createHaweaLake>;
  readonly height=(x:number,z:number)=>wanakaHeight(grid,x,z);
  readonly waterLevel=(x:number,z:number)=>haweaLevel(grid,x,z);
  constructor(scene:T.Scene,detailed:boolean){
    const {chart,rgb}=paintAlpineChart(grid,true,wanakaColor);
    this.chart=chart;
    this.lights=createWanakaAirport(scene,this.contacts,detailed);
    const developed=new Set<number>();
    const district=createWanakaLandscape(scene,this.height,detailed,developed);
    this.updateGroves=createWanakaGroves(scene,this.height,detailed,developed);
    this.updateTiles=createAlpineTiles(scene,grid,rgb,alpineSurface(detailed,district),detailed,hasHaweaVertex);
    this.updateLake=createHaweaLake(scene,grid,detailed);
  }
  update(night:boolean,windX:number,windZ:number,time:number,pilot:T.Vector3){
    this.lights.visible=night;
    updateWanakaWindsocks(this.lights,windX,windZ,time);
    this.updateTiles(pilot.x,pilot.z);
    this.updateGroves(pilot.x,pilot.z);
    this.updateLake(time,night);
  }
}
