import {lowlands} from './pacific-islands.mjs';
import {highlands,highlandHeight} from './highlands.mjs';
import {queenstownGrid,queenstownHeight} from './queenstown-grid.mjs';
import {wanakaGrid,wanakaFloor,haweaLevel} from './wanaka-grid.mjs';

// A local referee reuses the flight's existing grid. The standalone relay
// loads only the elevation raster, once, without importing Three or the DOM.
let tasman,queenstown,wanaka;
export function setTasmanGround(world){
  // Keep the height query's grid, never the entire rendered scene.
  tasman=world && {grid:world.grid,height:world.height};
}

export function setQueenstownGround(world){
  // Queenstown.height reads its module's shared grid, not the scene.
  queenstown=world && {height:world.height};
}

export function setWanakaGround(world){
  wanaka=world && {height:world.height,waterLevel:world.waterLevel};
}

function readTerrain(region){
  const fs=globalThis.process?.getBuiltinModule?.('node:fs');
  if(!fs)throw Error(region+' terrain must be registered before starting a local battle');
  const root=import.meta.url;
  const file=['../public/','../dist/'].map(path=>new URL(path+region.toLowerCase()+'.bin',root))
    .find(path=>fs.existsSync(path));
  if(!file)throw Error(region+' elevation grid unavailable');
  const bytes=fs.readFileSync(file);
  if(bytes.length!==601*801*2)throw Error('Invalid '+region+' elevation grid');
  return new Int16Array(bytes.buffer,bytes.byteOffset,601*801);
}

function queenstownTerrain(){
  const grid=queenstownGrid(readTerrain('Queenstown'));
  return {height:(x,z)=>queenstownHeight(grid,x,z)};
}

function wanakaTerrain(){
  const grid=wanakaGrid(readTerrain('Wanaka'));
  return {height:(x,z)=>wanakaFloor(grid,x,z),waterLevel:(x,z)=>haweaLevel(grid,x,z)};
}

export function rescueWaterLevel(map,x,z){
  return map==='wanaka'?(wanaka??=wanakaTerrain()).waterLevel(x,z):0;
}

function tasmanTerrain(){
  const source=readTerrain('Tasman');
  const h=new Float32Array(source);
  // Mirror CoastalHeights.ts using the unmodified neighbours throughout.
  for(let a=602;a<h.length-602;a++){
    if(source[a]<=60 || source[a-1]>30 || source[a+1]>30 || a%601===0 || a%601===600)continue;
    const ns=[-602,-601,-600,-1,1,600,601,602].map(d=>source[a+d]);
    const high=Math.max(0,...ns);
    if(high>30 || source[a]-high<=60 || Math.min(...ns)>0)continue;
    ns.sort((a,b)=>a-b);
    h[a]=Math.max(1,Math.round((Math.max(0,ns[3])+Math.max(0,ns[4]))/2));
  }
  // Tasman flattens bathymetry before triangulation and feathers the
  // airstrip into its surroundings. Only vertices within 860 m can blend.
  for(let a=0;a<h.length;a++)if(h[a]<=0)h[a]=-4;
  const course=-42*Math.PI/180,c=Math.cos(course),s=Math.sin(course);
  for(let x=-880;x<=880;x+=80)for(let z=-880;z<=880;z+=80){
    const a=(x+24000)/80+(z+40000)/80*601;
    const edge=Math.max(Math.abs(x*c-z*s)-210,Math.abs(-x*s-z*c)-540);
    const t=Math.max(0,Math.min(1,edge/210)),w=t*t*(3-2*t);
    h[a]=(1-w)*11+w*h[a];
  }
  return {height(x,z){
    const u=(x+24000)/80,v=(z+40000)/80;
    if(u<0 || u>=600 || v<0 || v>=800)return null;
    const a=Math.floor(u)+Math.floor(v)*601,f=u%1,g=v%1;
    const y=f+g<=1?h[a]*(1-f-g)+h[a+1]*f+h[a+601]*g:
      h[a+602]*(f+g-1)+h[a+601]*(1-f)+h[a+1]*(1-g);
    return y>0?y:null;
  }};
}

// Match PacificWorld.buildVolcanicIslands without creating a scene on the relay.
function hash(x,y){
  const s=Math.sin(x*127.1+y*311.7)*43758.5453123;
  return s-Math.floor(s);
}

function noise(x,y){
  const i=Math.floor(x),j=Math.floor(y),fx=x-i,fy=y-j;
  const u=fx*fx*(3-2*fx),v=fy*fy*(3-2*fy);
  const a=hash(i,j),b=hash(i+1,j),c=hash(i,j+1),d=hash(i+1,j+1);
  return a+(b-a)*u+(c-a)*v+(a-b-c+d)*u*v;
}

function fbm(x,y){
  let value=0,freq=1,amp=.5;
  for(let i=0;i<4;i++){
    value+=amp*noise(x*freq,y*freq);
    freq*=2.05;
    amp*=.5;
  }
  return value;
}

function lowlandHeight(map,{seed,r,h},x,z){
  const warp=(fbm((x+seed*31)*.012,(z-seed*17)*.012)-.5)*.36;
  const radius=Math.hypot(x,z)/r+warp;
  if(radius>=1.08)return -8;
  const t=Math.max(0,1-radius/1.05);
  const ridge=fbm((x+seed*53)*.018,(z+seed*29)*.018);
  const crag=fbm((x-seed*19)*.048,(z+seed*41)*.048);
  let height;
  if(map==='coral'){
    height=-3+h*Math.pow(t,1.12)*(.36+ridge*.52)+crag*t*6;
  }else if(map==='spires'){
    const q=Math.max(0,Math.min(1,(t-.12)/.5));
    const shoulder=q*q*(3-2*q);
    height=-4+h*(.18*t+.82*shoulder)*(.52+ridge*.61)+crag*t*19;
  }else{
    height=-4+Math.pow(t,1.38)*h*(.30+ridge*1.26)+crag*32*t+Math.sin(x*.073+ridge*6)*t*12;
  }
  if(radius<.16 && height>h*.65)height-=(.16-radius)*78;
  return height;
}

// Cache only touched islands, shared by every room. Compute individual vertices
// on demand so the first bailout never requires constructing an entire map.
const maps=new Map();
for(const [map,islands] of Object.entries({...lowlands,...highlands})){
  const alpine=Object.hasOwn(highlands,map);
  maps.set(map,islands.map(island=>{
    const segs=alpine?(island.r>2100?128:96):88;
    const size=island.r*2.15,step=size/segs;
    let heights;
    function vertex(i,j){
      heights??=new Float32Array((segs+1)**2).fill(NaN);
      const index=j*(segs+1)+i;
      if(Number.isNaN(heights[index])){
        // PlaneGeometry stores both the original positions and the final
        // heights in Float32 buffers before any collision interpolation.
        const x=Math.fround(i*step-size/2),z=Math.fround(j*step-size/2);
        heights[index]=alpine?highlandHeight(map,island,x,z):lowlandHeight(map,island,x,z);
      }
      return heights[index];
    }
    // Match the two triangles of each PacificWorld collision cell.
    function sample(x,z){
      const u=((x-island.x)/size+.5)*segs,v=((z-island.z)/size+.5)*segs;
      if(u<0 || v<0 || u>=segs || v>=segs)return -10;
      const i=Math.floor(u),j=Math.floor(v),dx=u-i,dz=v-j;
      return dx+dz<=1
        ? vertex(i,j)*(1-dx-dz)+vertex(i+1,j)*dx+vertex(i,j+1)*dz
        : vertex(i+1,j+1)*(dx+dz-1)+vertex(i,j+1)*(1-dx)+vertex(i+1,j)*(1-dz);
    }
    // A rendered Pacific island already has every vertex in triangle order.
    // Copy just the heights so unloading its geometry never retains a scene.
    function prime(vertices){
      const count=(segs+1)**2;
      if(vertices.length!==count*3)return;
      heights??=new Float32Array(count);
      let peak=0;
      for(let i=0;i<count;i++){
        heights[i]=vertices[3*i+1];
        if(heights[i]>heights[peak])peak=i;
      }
      return peak;
    }
    return {seed:island.seed,sample,prime};
  }));
}

// Resolve once per chart tile. Sampling the whole map would draw adjacent
// islands twice where their bounding squares overlap.
export function primeIsland(map,seed,vertices){
  return maps.get(map)?.find(grid=>grid.seed===seed)?.prime(vertices);
}

export function islandSampler(map,seed){
  return maps.get(map)?.find(grid=>grid.seed===seed)?.sample;
}

// Flight collision uses the highest surface where multiple islands overlap.
export function rescueGround(map,x,z){
  if(map==='tasman')return (tasman??=tasmanTerrain()).height(x,z)??-10;
  if(map==='queenstown')return (queenstown??=queenstownTerrain()).height(x,z)??-10;
  if(map==='wanaka')return (wanaka??=wanakaTerrain()).height(x,z)??-10;
  let ground=-10;
  for(const grid of maps.get(map)??[])ground=Math.max(ground,grid.sample(x,z));
  return ground;
}
