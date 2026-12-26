import {lowlands} from './pacific-islands.mjs';
import {highlands,highlandHeight} from './highlands.mjs';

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
    return {x:island.x,z:island.z,size,segs,vertex};
  }));
}

// PacificWorld.getIslandCollisionHeight uses the diagonal between (1,0)
// and (0,1), and the highest surface where multiple islands overlap.
export function rescueGround(map,x,z){
  let ground=-10;
  for(const grid of maps.get(map)??[]){
    const {size,segs,vertex}=grid;
    const u=((x-grid.x)/size+.5)*segs,v=((z-grid.z)/size+.5)*segs;
    if(u<0 || v<0 || u>=segs || v>=segs)continue;
    const i=Math.floor(u),j=Math.floor(v),dx=u-i,dz=v-j;
    const height=dx+dz<=1
      ? vertex(i,j)*(1-dx-dz)+vertex(i+1,j)*dx+vertex(i,j+1)*dz
      : vertex(i+1,j+1)*(dx+dz-1)+vertex(i,j+1)*(1-dx)+vertex(i+1,j)*(1-dz);
    ground=Math.max(ground,height);
  }
  return ground;
}
