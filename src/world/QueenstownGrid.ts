import {Vector3} from 'three';

export const lakeDatum=310;
export const queenstownCourse=-78*Math.PI/180;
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

export function queenstownStrip(x:number,z:number){
  const cross=x*c-z*s,along=-x*s-z*c;
  return {cross,along,sealed:Math.abs(cross)<=22.5 && Math.abs(along)<=945.5,grass:false};
}

// Level the runway and apron only. Smooth their transition to the original
// land surface outside the airfield, extending the runway embankment over coarse shoreline samples.
export function queenstownGrid(raw:Int16Array){
  if(raw.length!==601*801)throw Error('Invalid Queenstown elevation grid');
  const grid=new Float32Array(raw);
  for(let j=-12;j<=12;j++)for(let i=-18;i<=18;i++){
    const k=(j+500)*601+300+i;
    const {cross,along}=queenstownStrip(i*80,j*80);
    const t=Math.max(0,Math.min(1,Math.max(Math.abs(cross)-345,Math.abs(along)-1080)/240));
    grid[k]=47+(grid[k]-47)*t*t*(3-2*t);
  }
  return grid;
}

// Match the two triangles of the near mesh, including their shared diagonal.
export function queenstownHeight(grid:Float32Array,x:number,z:number){
  const u=(x+24000)/80,v=(z+40000)/80;
  if(!(u>=0 && u<600 && v>=0 && v<800))return null;
  const k=Math.floor(u)+601*Math.floor(v),a=u%1,b=v%1;
  const h=a+b<=1?grid[k]*(1-a-b)+grid[k+1]*a+grid[k+601]*b:
    grid[k+602]*(a+b-1)+grid[k+601]*(1-a)+grid[k+1]*(1-b);
  return h>0?h:null;
}

export function queenstownStart(start:'cold'|'runway'|'air',airSpawn?:'abel'|'mapua'|'bay'|'peaks'){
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
