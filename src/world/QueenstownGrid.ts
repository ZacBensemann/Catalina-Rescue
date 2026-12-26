import type {MissionConfig} from '../types.ts';
import {Vector3} from 'three';
import {queenstownCourse,queenstownStrip} from '../../server/queenstown-grid.mjs';
export {queenstownCourse,queenstownStrip,queenstownGrid,queenstownHeight} from '../../server/queenstown-grid.mjs';

export const lakeDatum=310;
const c=Math.cos(queenstownCourse),s=Math.sin(queenstownCourse);
export const queenstownLandmarks=[
  ['NZQN',0,0],['Queenstown Bay',-6900,1650],['Ben Lomond',-9760,-1600],
  ['Kelvin Heights',-3360,2000],['The Remarkables',5440,5600],
  ['Arrowtown',7600,-8800],['Coronet Peak',0,-11680],
  ['Walter Peak',-17800,10880],['Lake Wakatipu',-4900,5750]
] as const;

export function queenstownRunway(cross:number,along:number,y=47){
  return new Vector3(cross*c-along*s,y,-cross*s-along*c);
}

export function queenstownStart(start:'cold'|'runway'|'air',airSpawn?:MissionConfig['airSpawn']){
  if(start==='air'){
    if(airSpawn==='bay')return {position:new Vector3(-10000,445,4100),heading:-.99};
    if(airSpawn==='peaks')return {position:new Vector3(1700,1580,10300),heading:-.25};
    return {position:queenstownRunway(0,-3850,225),heading:queenstownCourse};
  }
  return {position:queenstownRunway(0,-805.5,48.5),heading:queenstownCourse};
}

// A three-and-a-third degree game approach meets the initial C172 glide
// position, aiming 145 m beyond either threshold. Signs are pilot-relative.
export function queenstownFinal(p:Vector3,v:Vector3){
  const {along,cross}=queenstownStrip(p.x,p.z);
  const direction=along<0?1:-1;
  const range=Math.abs(along)-800;
  if(range< -80 || range>4200 || Math.abs(cross)>Math.max(75,range*.23) ||
    (-v.x*s-v.z*c)*direction<Math.hypot(v.x,v.z)*.87)return;
  const target=48.5+Math.max(0,range)*.058;
  if(p.y>target+180)return;
  const offset=cross*direction;
  const line=Math.abs(offset)<Math.max(4,range*.007)?'CENTRED':offset>0?'STEER LEFT':'STEER RIGHT';
  const glide=range<100?'FLARE':Math.abs(p.y-target)<Math.max(4,range*.005)?'ON SLOPE':p.y>target?'HIGH':'LOW';
  return 'NZQN '+(Math.max(0,range)/1000).toFixed(1)+' KM / RWY '+(direction>0?'05':'23')+' · '+line+' · '+glide;
}
