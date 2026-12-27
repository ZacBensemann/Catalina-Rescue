import {BufferGeometry, Color, Float32BufferAttribute} from 'three';
import type {Passage} from '../game/NatureRoutes.ts';

// Half depth, roof thickness, left and right spires, opening profile,
// ridge offset and shoulder width. The course alternates daylight and caves.
const forms=[
  [32, 23, 156, 32, 2.5, -140, 290],   // Sky Bridge
  [46, 65, 20, 212, 1.45, 126, 240],   // Needle Eye
  [105, 94, 54, 82, 4.5, 37, 326],     // Sea Grotto
  [48, 36, 212, 110, 1.7, -144, 300],  // Split Pinnacle
  [114, 48, 90, 46, 3.6, -55, 322],    // Jungle Tunnel
  [57, 36, 8, 14, 6, 66, 263],         // Stone Table
  [90, 137, 170, 129, 1.3, 42, 310],   // Cathedral
  [35, 57, 22, 173, 2.6, -82, 242],    // Razorback
  [108, 110, 42, 130, 4.4, -45, 328],  // Echo Cavern
  [26, 20, 108, 9, 3.2, -146, 251],    // Knife Bridge
  [53, 37, 172, 220, 1.65, 125, 285],  // Twin Spires
  [119, 86, 38, 9, 5, 102, 320],       // Flooded Cave
  [64, 96, 118, 121, 2.2, 0, 297],     // Crown Arch
  [51, 33, 25, 214, 3.9, 141, 329],    // Giant's Causeway
];
// Rock joints control the skyline, exposed cliff faces and offshore remnants
// together. Keep all three independent of the surveyed opening below.
const geology=[
  'bridge','karst','grotto','karst','jungle','table','cathedral',
  'blade','grotto','bridge','karst','grotto','crown','columns'
] as const;
const half=18;
const tau=2*Math.PI;
const bell=(x:number)=>Math.exp(-x*x);
const clamp=(x:number)=>Math.min(1,Math.max(0,x));

// Interpolate the same cross-section vertices used by the collision mesh.
function vault(g:Passage,i:number,index:number){
  const u=i/half;
  if(Math.abs(i)>=half)return 0;
  const exponent=forms[index][4];
  const curve=Math.sqrt(1-Math.abs(u)**exponent);
  const shoulder=1+.18*u*Math.sin(index*7+g.x*.01)+.034*Math.sin(i*.71+index);
  const clearance=(g.y+26)*clamp((g.radius-Math.abs(u)*g.radius)/16);
  return Math.max(clearance,2*g.y*curve*shoulder);
}

export function stoneAt(g:Passage,x:number,index:number){
  if(Math.abs(x)>=g.radius || index<0)return 0;
  index=g.formation??index;
  const u=x/g.radius*half,i=Math.floor(u);
  return vault(g,i,index)*(1-(u-i))+vault(g,i+1,index)*(u-i);
}

/** A continuous vaulted shell, flanking sea stacks and foliage in one draw.
 * Every triangle, including the overhangs, goes into ArchContacts. */
export function arch(g:Passage,index:number){
  index=g.formation??index;
  const [depth,thickness,left,right,,offset,span]=forms[index];
  const rock=geology[index];
  const columns=rock==='columns'||rock==='cathedral';
  const thin=rock==='bridge'||rock==='blade';
  const lush=rock==='jungle'||rock==='grotto';
  const trees=rock==='jungle'?1.5:(thin||columns ? .68 : 1);
  const phase=index*1.94+g.x*.014+g.z*.008;
  const vertices:number[]=[],colors:number[]=[],indices:number[]=[];
  const color=new Color();
  function add(x:number,y:number,z:number,tint:number,value=1){
    vertices.push(x,y,z);
    color.setHex(tint).multiplyScalar(value);
    colors.push(color.r,color.g,color.b);
    return vertices.length/3-1;
  }
  function join(a:number,b:number,count:number){
    for(let i=0;i<count;i++){
      const j=(i+1)%count;
      indices.push(a+i,b+i,b+j,b+j,a+j,a+i);
    }
  }
  const field=(x:number,y:number)=>.54*Math.sin(x*1.72+y*.39+phase)
    +.29*Math.cos(x*.35-y*2.31)+.17*Math.sin(x*8.17+y*4.5);
  function stone(x:number,y:number,z:number,n:number,moss:boolean,light:number){
    const seam=Math.cos(x*.175+y*.014+z*.042+phase);
    const bed=Math.cos(y*.11+x*.018+Math.sin(x*.037+z*.027)+phase);
    const vein=columns?seam:bed;
    const baseTint=columns?0x52565d:rock==='table'?0x927661:rock==='karst'?0x8b887a:0x646665;
    const tint=y<4?0x264341:y<9?0x968d75:moss?(n>.23?0x738648:0x3c5c34):
      vein>.78?(columns?0x797b79:0xb19c80):vein<-.73?0x41484c:baseTint;
    add(x,y,z,tint,light*(.94+n*.21+seam*.12));
  }
  // A broken tropical canopy. Each skirt sits inside the summit it grows on.
  function crown(x:number,y:number,z:number,r:number,seed:number){
    const sway=field(seed,3),h=r*(1.05+.52*field(seed,1));
    const top=add(x+r*sway*.47,y+h,z,sway>.4?0x8c9f46:sway<-.4?0x477238:0x678636);
    for(let i=0;i<6;i++){
      const a=tau*i/6+seed;
      const n=field(seed,i);
      const w=r*(1+.26*n);
      add(x+Math.cos(a)*w,y+h*(.32+n*.32),z+Math.sin(a)*w,0x40652d,.95+.4*n);
      add(x+Math.cos(a)*r*.69,y-r*.48,z+Math.sin(a)*r*.69,0x173e29);
      const k=top+1+2*i,l=top+1+2*((i+1)%6);
      indices.push(top,l,k,k,l,l+1,k,l+1,k+1);
    }
  }
  function vine(anchor:number,length:number,seed:number,side:number){
    const p=anchor*3,x=vertices[p],y=vertices[p+1],z=vertices[p+2];
    let a=anchor;
    for(let j=1;j<=5;j++){
      const f=j/5,n=field(seed,j),w=(1-f)*2.6+.22;
      const u=x+f*(3*n+field(seed,2)*6),h=y-f*length,d=z+side*f*5;
      const b=add(u-w,h,d,0x436828,1+n*.4);
      add(u+w,h,d+1,0x83a33b,1+n*.4);
      // Share the rock vertex so the first triangle meets even a sharp lip.
      if(j===1)indices.push(b,anchor,b+1);
      else indices.push(a,a+1,b,b,a+1,b+1);
      a=b;
    }
  }

  function skyline(x:number,i:number,out:number){
    const side=x<0?-1:1;
    const spire=x<0?left:right;
    const foot=Math.abs(x)-g.radius;
    const fault=field(i*.24,side);
    const crest=foot-42-21*Math.sin(phase+side);
    const base=2*g.y+thickness;
    // A short eroded tail on the lee side, with a longer descending spur
    // opposite it. In particular the knife bridges lose their heavy flanks.
    const taper=clamp((1-out)*(thin?1.08:1.58)+out*side*.23*Math.sin(phase));
    const shoulder=base*(thin?taper:Math.sqrt(taper));
    const ridge=spire*bell(crest/(rock==='karst'?29:46));
    const chip=12*fault+5*field(i,9);
    switch(rock){
      case 'bridge':return shoulder+ridge+chip*.56-10*bell(x/60);
      case 'blade':return shoulder+ridge+.32*x+chip;
      case 'table':return shoulder+6*Math.sin(x*.022)+chip*.29-18*clamp(foot/19);
      case 'karst':return shoulder+ridge+chip+spire*.55*bell((crest-69)/21);
      case 'cathedral':return shoulder+ridge+86*bell((x-offset)/29)+chip*1.6;
      case 'crown':return shoulder+ridge+98*bell(x/31)+chip;
      case 'columns':return shoulder+ridge+27*Math.floor((x+offset)/75)+chip*.41;
      case 'grotto':return shoulder+ridge+chip+43*bell((x-offset)/88);
      case 'jungle':return shoulder+ridge+chip+61*bell((x-offset)/56)+32*bell((crest-70)/50);
    }
  }

  const ledges=18;
  let previous=-1;
  for(let i=-half-ledges;i<=half+ledges;i++){
    const out=Math.max(0,Math.abs(i)-half)/ledges;
    const x=out?Math.sign(i)*(g.radius+out*(span-g.radius)):g.radius*i/half;
    const floor=out?-17:vault(g,i,index);
    const top=Math.max(floor+12,skyline(x,i,out)*clamp((1-out)*6));
    const d=Math.min(125,depth*(.91+.14*field(i*.31,3)) + out*38);
    const axis=out*17*Math.sin(x*.029+phase);
    const flute=field(i*.53,1);
    const start=vertices.length/3;
    // The underside flares out from the scoring plane towards both mouths.
    for(let j=0;j<28;j++){
      const s=j>14?-1:1,k=Math.min(j,28-j),n=field(i,j);
      const edge=k<=5?k/5:k<11?1:Math.sqrt((14-k)/4);
      const height=k<=5?.18*(k/5)**2:k<=11?.18+.71*(k-5)/6:.89+.11*(k-11)/3;
      const y=floor+(top-floor)*height*(1+.075*n*(1-height));
      // Retain the whole flared vault. Cut grooves above its lip that
      // continue up the face instead of independent noise at each vertex.
      const face=clamp((k-5)/2)*edge;
      const groove=columns ? .25*flute : rock==='table' ? .16*Math.cos(2*k) : .18*flute+.1*field(i*.15,s);
      const z=axis+s*d*edge*(1+.086*n+face*groove);
      const u=x+edge*n*(out?5:1.5);
      const green=k>=12 || (k>=7 && n+.2*Math.sin(i*.4+phase)>(lush ? .25 : .69));
      stone(u,y,z,n,green,k<6 ? .31+.105*k : .91+.18*flute);
    }
    if(previous>=0)join(previous,start,28);
    previous=start;
    if(out>.85||top<16)continue;
    const n=field(i,5);
    // Grow clumps directly from summit and shoulder vertices, including
    // the steep notches where an estimated height would leave floating trees.
    for(const j of [12,14,16]){
      const m=field(i*.47,j),p=(start+j)*3;
      if(m+.3*n>(j===14?-.5:.28)-(trees-1)){
        crown(vertices[p],vertices[p+1],vertices[p+2],trees*(5+3*field(i,j)),i+j);
      }
    }
    // Root vines at the actual front and back lip, clear of the swept opening.
    if(Math.abs(x)>g.radius+10 && n>(lush?-.55:.18)){
      for(const j of [7,21]){
        for(let k=0;k<(lush?4:2);k++)
          vine(start+j,trees*(17+11*(1+field(i,k))),i+k,j===21?-1:1);
      }
    }
  }
  // Batched sea stacks. The first rings describe a dark wet foot, tidal
  // notch and pale exposed lip. Grouped remnants descend from a single fault.
  function stack(x:number,z:number,r:number,h:number,seed:number){
    const sides=columns?6:8;
    const lean=r*(columns ? .12 : .56)*field(seed,4);
    const flat=columns||rock==='table';
    const levels=[-8,2,6,9,h*.38+6,h*.74+2,h];
    for(const [k,level] of levels.entries()){
      const f=Math.max(0,level/h),base=vertices.length/3;
      for(let j=0;j<sides;j++){
        const a=tau*j/sides+phase,m=field(j,seed+k*.13);
        const notch=k===2 ? -.12 : k===1 ? .12 : 0;
        const w=r*(1.04+notch-(flat ? .13 : .42)*f+(flat ? .05 : .17)*m-(flat?0:.28)*f**6);
        const y=level+m*(1+f*(flat?1:5));
        stone(x+lean*f+w*Math.cos(a),y,z+w*Math.sin(a),m,k===6&&!columns,k===2 ? .78 : 1);
      }
      if(k)join(base-sides,base,sides);
      if(k===6){
        const peak=add(x+lean,h+2,z,columns?0x777c74:0x5c743b);
        for(let j=0;j<sides;j++)indices.push(peak,base+(j+1)%sides,base+j);
        if(field(seed,9)>(columns ? .39 : -.52))crown(x+lean,h+2,z,trees*Math.min(7,.5*r),seed);
      }
    }
  }
  for(const side of [-1,1]){
    const spire=side<0?left:right;
    const groups=columns?3:thin?1:2;
    for(let i=0;i<groups;i++){
      const seed=side*(i+5),n=field(seed,1);
      const count=columns?5:3;
      const radius=columns?12:rock==='table'?34:22+6*n;
      const center=g.radius+58+(span-g.radius-115)*(i+.45+.35*n)/groups;
      const lip=(i===1?1:-1)*(depth*.83+26+19*n);
      const height=(2*g.y+spire+thickness)*(.52+.24*n)*(1-.22*i);
      for(let j=0;j<count;j++){
        const f=j/(count-1),m=field(seed,j+2);
        const r=radius*(1+.24*m-.36*f);
        const x=Math.max(g.radius+2*r+4,center+(j-1)*radius*1.37);
        const z=lip+radius*(m+.8*f);
        stack(side*x,z,r,Math.max(20,height*(1-.76*f+.26*m)),seed*9+j);
      }
    }
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
