import {Vector3} from 'three';

export const wanakaDatum=277;
export const wanakaCourse=-140.2*Math.PI/180;
const c=Math.cos(wanakaCourse),s=Math.sin(wanakaCourse);
const upperLake=new WeakMap<Float32Array,Uint8Array>();

export function wanakaRunway(cross:number,along:number,y=71){
  return new Vector3(cross*c-along*s,y,-cross*s-along*c);
}

export function wanakaStrip(x:number,z:number){
  const cross=x*c-z*s,along=-x*s-z*c;
  return {cross,along,sealed:Math.abs(cross)<=15 && Math.abs(along)<=600,
    grass:Math.abs(cross+47)<=15 && Math.abs(along)<=460};
}

export function wanakaGrid(raw:Int16Array){
  if(raw.length!==601*801)throw Error('Invalid Wānaka elevation grid');
  const grid=new Float32Array(raw);
  // 61 m is also a valid dry elevation. Keep the original lake membership
  // so neither rendering nor physics floods unrelated valleys.
  const mask=new Uint8Array(raw.length);
  for(let k=0;k<raw.length;k++)if(raw[k]===-65){
    mask[k]=1;
    grid[k]=61;
  }
  upperLake.set(grid,mask);
  // Include a full interpolation cell around the strip and hangar apron.
  for(let j=-15;j<=15;j++)for(let i=-15;i<=15;i++){
    const k=(j+500)*601+300+i;
    const {cross,along}=wanakaStrip(i*80,j*80);
    const runway=Math.max(Math.abs(cross)-75,Math.abs(along)-630);
    const apron=Math.max(Math.abs(cross-150)-100,Math.abs(along)-390);
    const t=Math.max(0,Math.min(1,(Math.min(runway,apron)-115)/220));
    grid[k]=71+(grid[k]-71)*t*t*(3-2*t);
  }
  return grid;
}

export function hasHaweaVertex(grid:Float32Array,index:number){
  return upperLake.get(grid)?.[index]===1;
}

// Use precisely the near terrain mesh's triangle diagonal. A submerged
// triangle is identified by the original lake mask, not the nearest pixel.
function surface(grid:Float32Array,x:number,z:number){
  const u=(x+24000)/80,v=(z+40000)/80;
  if(!(u>=0 && u<600 && v>=0 && v<800))return 0;
  const k=Math.floor(u)+601*Math.floor(v),a=u%1,b=v%1;
  const first=a+b<=1;
  const h=first?grid[k]*(1-a-b)+grid[k+1]*a+grid[k+601]*b:
    grid[k+602]*(a+b-1)+grid[k+601]*(1-a)+grid[k+1]*(1-b);
  if(h>65)return h;
  const mask=upperLake.get(grid);
  if(mask && (mask[k+1] || mask[k+601] || mask[first?k:k+602]))return -65;
  return Math.max(0,h);
}

export function wanakaHeight(grid:Float32Array,x:number,z:number){
  const h=surface(grid,x,z);
  return h>0?h:null;
}

export function haweaLevel(grid:Float32Array,x:number,z:number){
  return surface(grid,x,z)===-65?65:0;
}

export const wanakaLandmarks=[
  ['NZWF',0,0],['Wānaka',-9000,-2700],['Mount Iron',-6400,-3280],
  ['Roys Peak',-15280,-880],['Glendhu Bay',-18500,-6300],
  ['Lake Wānaka',-8000,-25600],['Lake Hāwea',2400,-24000],
  ['Mount Maude',-2080,-13360],['Mount Barker',-4080,4160]
] as const;

export function wanakaStart(start:'cold'|'runway'|'air',airSpawn?:'abel'|'mapua'|'bay'|'peaks'|'hawea'){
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
