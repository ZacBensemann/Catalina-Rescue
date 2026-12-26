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
  const [depth,thickness,left,right,profile,offset,span]=forms[index];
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
    const layer=y*.139+x*.033+Math.sin(x*.07+z*.05)+phase;
    const vein=Math.cos(layer);
    const tone=y<4?0x274747:moss?(n>.25?0x668134:0x345931):
      vein>.91?0x9c8973:vein<-.32?0x52565a:0x716c65;
    add(x,y,z,tone,light*(.93+n*.29));
  }
  // A broken tropical canopy. Each skirt sits inside the summit it grows on.
  function crown(x:number,y:number,z:number,r:number,seed:number){
    const top=add(x+r*.27,y+r*1.32,z,r>6?0x739039:0x87a545);
    for(let i=0;i<6;i++){
      const a=tau*i/6+seed;
      const n=field(seed,i);
      add(x+Math.cos(a)*r,y+r*(.14+n*.32),z+Math.sin(a)*r,0x385f2a,.95+.4*n);
      add(x+Math.cos(a)*r*.78,y-r*.82,z+Math.sin(a)*r*.78,0x173e29);
      const k=top+1+2*i,l=top+1+2*((i+1)%6);
      indices.push(top,l,k,k,l,l+1,k,l+1,k+1);
    }
  }
  function vine(x:number,y:number,z:number,length:number,seed:number){
    let a=-1;
    for(let j=0;j<=5;j++){
      const f=j/5,n=field(seed,j),w=(1-f)*2.6+.22;
      const u=x+2*n,h=y-f*length,d=z+f*2;
      const b=add(u-w,h,d,0x436828,1+n*.4);
      add(u+w,h,d+1,0x83a33b,1+n*.4);
      if(j)indices.push(a,a+1,b,b,a+1,b+1);
      a=b;
    }
  }

  const ledges=18;
  let previous=-1;
  for(let i=-half-ledges;i<=half+ledges;i++){
    const out=Math.max(0,Math.abs(i)-half)/ledges;
    const x=out?Math.sign(i)*(g.radius+out*(span-g.radius)):g.radius*i/half;
    const floor=out?-17:vault(g,i,index);
    const ridge=left*bell((x+137)/(28+left*.11))+right*bell((x-144)/(31+right*.08));
    const shelf=clamp((1-out)*2.15);
    const relief=profile>5?.28:1;
    const peak=(2*g.y+thickness+ridge+relief*(.32*thickness*bell((x-offset)/67)
      +11*field(i*.44,2)+6*field(i,9)))*Math.sqrt(shelf);
    const top=Math.max(floor+12,peak);
    const d=Math.min(125,depth*(.91+.14*field(i*.31,3)) + out*38);
    const axis=out*17*Math.sin(x*.029+phase);
    const start=vertices.length/3;
    // The underside flares out from the scoring plane towards both mouths.
    for(let j=0;j<28;j++){
      const s=j>14?-1:1,k=Math.min(j,28-j),n=field(i,j);
      const edge=k<=5?k/5:k<11?1:Math.sqrt((14-k)/4);
      const height=k<=5?.18*(k/5)**2:k<=11?.18+.71*(k-5)/6:.89+.11*(k-11)/3;
      const y=floor+(top-floor)*height*(1+.075*n*(1-height));
      const z=axis+s*d*edge*(1+.086*n);
      const u=x+edge*n*(out?5:1.5);
      const green=k>=12 || (k>=7 && n+.2*Math.sin(i*.4+phase)>.58);
      stone(u,y,z,n,green,k<6?.36+.1*k:.97);
    }
    if(previous>=0)join(previous,start,28);
    previous=start;
    if(out>.85)continue;
    const n=field(i,5);
    if(n>-.55)crown(x,top-1,axis,5+n*3,i);
    if(n>.03)crown(x+3,top-5,axis-d*.34,5+3*field(i,4),i+8);
    // Root vines at the actual front and back lip, clear of the swept opening.
    if(Math.abs(x)>g.radius+10 && n>-.52){
      for(const j of [7,21]){
        const p=(start+j)*3;
        for(let k=0;k<3;k++)vine(vertices[p]+2*k,vertices[p+1]+3,
          vertices[p+2]+(j===21?-2:2),17+11*(1+field(i,k)),i+k);
      }
    }
  }
  // Eroded buttresses extend towards the aircraft, breaking up each entrance.
  for(const side of [-1,1])for(let i=0;i<7;i++){
    const seed=side*(i+1),n=field(seed,1),r=18+8*(1+n);
    const x=side*(g.radius+53+25*i),z=(i%3===1?1:-1)*(57+25*n);
    const h=(.44+.33*n)*(2*g.y+(side<0?left:right))*(1-i*.09)+25;
    const lean=14*field(seed,4);
    for(let k=0;k<=7;k++){
      const f=k/7,base=vertices.length/3;
      for(let j=0;j<9;j++){
        const a=tau*j/9+phase,m=field(j,seed+k*.21);
        const w=r*(1.2-.5*f+.18*m-.29*f**8);
        stone(x+lean*f+w*Math.cos(a),-17+(h+17)*f+4*m,z+w*Math.sin(a),m,k>=6,1);
      }
      if(k)join(base-9,base,9);
      if(k===7){
        const peak=add(x+lean,h+4,z,0x668336);
        for(let j=0;j<9;j++)indices.push(peak,base+(j+1)%9,base+j);
        for(let t=0;t<5;t++)crown(x+lean+7*Math.cos(t*2),h+1,z+6*Math.sin(t*2),7+2*field(t,seed),seed+t);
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
