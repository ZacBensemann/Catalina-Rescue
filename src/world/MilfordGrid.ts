import {Vector3} from 'three';
import type {MissionConfig} from '../types.ts';

export const milfordDatum=0;
// Aim the game departure along the open reach past the headland.
export const milfordCourse=40*Math.PI/180;
const c=Math.cos(milfordCourse),s=Math.sin(milfordCourse);

export function milfordRunway(cross:number,along:number,y=3){
  return new Vector3(cross*c-along*s,y,-cross*s-along*c);
}

export function milfordStrip(x:number,z:number){
  const cross=x*c-z*s,along=-x*s-z*c;
  return {cross,along,sealed:Math.abs(cross)<=8 && Math.abs(along)<=383.5,grass:false};
}

export function milfordGrid(raw:Int16Array){
  if(raw.length!==601*801)throw Error('Invalid Milford elevation grid');
  const grid=new Float32Array(raw);
  for(let j=-10;j<=10;j++)for(let i=-10;i<=10;i++){
    const k=(j+500)*601+300+i;
    const {cross,along}=milfordStrip(i*80,j*80);
    const runway=Math.max(Math.abs(cross)-45,Math.abs(along)-410);
    const apron=Math.max(Math.abs(cross-112.5)-67.5,Math.abs(along)-260);
    const t=Math.max(0,Math.min(1,(Math.min(runway,apron)-115)/165));
    grid[k]=3+(grid[k]-3)*t*t*(3-2*t);
  }
  return grid;
}

export function milfordHeight(grid:Float32Array,x:number,z:number){
  const u=(x+24000)/80,v=(z+40000)/80;
  if(!(u>=0 && u<600 && v>=0 && v<800))return null;
  const k=Math.floor(u)+601*Math.floor(v),a=u%1,b=v%1;
  const h=a+b<=1?grid[k]*(1-a-b)+grid[k+1]*a+grid[k+601]*b:
    grid[k+602]*(a+b-1)+grid[k+601]*(1-a)+grid[k+1]*(1-b);
  return h>0?h:null;
}

export const milfordLandmarks=[
  ['NZMF',0,0],['Bowen Falls',108,-1019],['Milford Sound',-2000,-3400],
  ['Mitre Peak',-5420,-4530],['The Lion',-3100,-7050],
  ['Stirling Falls',-3958,-6928],['Dale Point',-8310,-8170],
  ['St Anne’s Point',-10625,-13120],['Tasman Sea',-17000,-16500]
] as const;

export function milfordStart(start:'cold'|'runway'|'air',airSpawn?:MissionConfig['airSpawn']){
  if(start==='air'){
    if(airSpawn==='bay')return {position:new Vector3(-10400,160,-11800),heading:-2.66};
    if(airSpawn==='peaks')return {position:new Vector3(-2500,1850,-4700),heading:1.63};
    // View Stirling's west-facing cascade beyond the left wing on the way in.
    if(airSpawn==='falls')return {position:new Vector3(-5140,320,-7050),heading:-2.267};
    return {position:milfordRunway(0,3400,184.3),heading:milfordCourse-Math.PI};
  }
  return {position:milfordRunway(0,-350,4.5),heading:milfordCourse};
}

// Guide arrivals from the water only. The opposite extended centreline
// runs into the mountains, so a straight-in cue there would be misleading.
export function milfordFinal(p:Vector3,v:Vector3){
  const {along,cross}=milfordStrip(p.x,p.z);
  const range=along-300;
  if(range< -80 || range>4200 || Math.abs(cross)>Math.max(75,range*.23) ||
    v.x*s+v.z*c<Math.hypot(v.x,v.z)*.87)return;
  const target=4.5+Math.max(0,range)*.058;
  if(p.y>target+180)return;
  const line=Math.abs(cross)<Math.max(3,range*.007)?'CENTRED':cross<0?'STEER LEFT':'STEER RIGHT';
  const glide=range<100?'FLARE':Math.abs(p.y-target)<Math.max(4,range*.005)?'ON SLOPE':p.y>target?'HIGH':'LOW';
  return 'NZMF '+(Math.max(0,range)/1000).toFixed(1)+' KM / RWY 11 · '+line+' · '+glide;
}
