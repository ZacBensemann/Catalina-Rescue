import type {MissionConfig} from '../types.ts';
import {Vector3} from 'three';
import {wanakaCourse,wanakaStrip} from '../../server/wanaka-grid.mjs';
export {wanakaCourse,wanakaStrip,wanakaGrid,hasHaweaVertex,wanakaHeight,haweaLevel,wanakaFloor} from '../../server/wanaka-grid.mjs';

export const wanakaDatum=277;
const c=Math.cos(wanakaCourse),s=Math.sin(wanakaCourse);

export function wanakaRunway(cross:number,along:number,y=71){
  return new Vector3(cross*c-along*s,y,-cross*s-along*c);
}

export const wanakaLandmarks=[
  ['NZWF',0,0],['Wānaka',-9000,-2700],['Mount Iron',-6400,-3280],
  ['Roys Peak',-15280,-880],['Glendhu Bay',-18500,-6300],
  ['Lake Wānaka',-8000,-25600],['Lake Hāwea',2400,-24000],
  ['Mount Maude',-2080,-13360],['Mount Barker',-4080,4160]
] as const;

export function wanakaStart(start:'cold'|'runway'|'air',airSpawn?:MissionConfig['airSpawn']){
  if(start==='air'){
    if(airSpawn==='bay')return {position:new Vector3(-18500,500,-6300),heading:-.54};
    if(airSpawn==='peaks')return {position:new Vector3(-17500,1690,-3700),heading:-2.47};
    if(airSpawn==='hawea')return {position:new Vector3(1800,510,-15800),heading:-.05};
    return {position:wanakaRunway(0,-3580,252.3),heading:wanakaCourse};
  }
  return {position:wanakaRunway(0,-490,72.5),heading:wanakaCourse};
}

// A three-and-a-third degree game approach meets the initial C172 glide
// position, aiming 120 m beyond either threshold. Signs are pilot-relative.
export function wanakaFinal(p:Vector3,v:Vector3){
  const {along,cross}=wanakaStrip(p.x,p.z);
  const direction=along<0?1:-1;
  const range=Math.abs(along)-480;
  if(range< -80 || range>4200 || Math.abs(cross)>Math.max(75,range*.23) ||
    (-v.x*s-v.z*c)*direction<Math.hypot(v.x,v.z)*.87)return;
  const target=72.5+Math.max(0,range)*.058;
  if(p.y>target+180)return;
  const offset=cross*direction;
  const line=Math.abs(offset)<Math.max(4,range*.007)?'CENTRED':offset>0?'STEER LEFT':'STEER RIGHT';
  const glide=range<100?'FLARE':Math.abs(p.y-target)<Math.max(4,range*.005)?'ON SLOPE':p.y>target?'HIGH':'LOW';
  return 'NZWF '+(Math.max(0,range)/1000).toFixed(1)+' KM / RWY '+(direction>0?'11':'29')+' · '+line+' · '+glide;
}
