import * as T from 'three';

// A preview tree is only a few pixels across at the normal lobby camera.
// Bake branching silhouettes and foliage lighting into four small cutouts.
// Transparent texels keep a mid-green tint for clean filtered edges.
function foliage(pine:boolean,tropical:boolean){
  const data=new Uint8Array(256*256*4);
  let seed=127;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<data.length;i+=4){
    data[i]=125;data[i+1]=146;data[i+2]=126;
  }
  let tile=0;
  function daub(x:number,y:number,w:number,h:number,light:number,bark=false){
    const left=Math.max(4,Math.floor(x-w)),right=Math.min(123,Math.ceil(x+w));
    const low=Math.max(4,Math.floor(y-h)),high=Math.min(123,Math.ceil(y+h));
    for(let j=low;j<=high;j++)for(let i=left;i<=right;i++){
      const u=(i-x)/w,v=(j-y)/h;
      if(u*u+v*v>.83+.32*random())continue;
      const offset=4*(i+(tile%2)*128+256*(j+(tile>>1)*128));
      const l=Math.min(1,light*(.81-.09*u+.19*v+.34*random()));
      data[offset]=Math.min(255,l*(bark?330:230+34*l));
      data[offset+1]=l*(bark?187:255);
      data[offset+2]=l*(bark?139:238-39*l);
      data[offset+3]=255;
    }
  }
  function branch(x:number,y:number,dx:number,dy:number,w:number){
    const n=Math.ceil(Math.hypot(dx,dy)/w);
    for(let i=0;i<=n;i++)daub(x+dx*i/n,y+dy*i/n,w,w*1.25,.46,true);
  }
  // Break each bough into asymmetric sprays. The lit side faces up and
  // left, with overlapping tiers of shadow below the fine twigs.
  function spray(x:number,y:number,r:number,light:number){
    daub(x,y,r*.78,r*.42,.61*light);
    for(let i=0;i<36;i++){
      const dx=(random()-.5)*1.93,dy=random()-.48;
      const w=r*(.10+.25*random());
      daub(x+dx*r,y+dy*r*(.97-dx*dx*.63),w,w*.8,
        light*(.83+dy*.43-dx*.1+.23*random()));
    }
  }
  for(tile=0;tile<4;tile++){
    // Three different tree profiles and a low fern skirt. The side stems
    // differ in height, lean and spacing within the same stand.
    for(const side of [-1,1,0]){
      const x=64+side*(26+10*random()),h=(side?49+35*random():94+12*random());
      const lean=(random()-.5)*18;
      if(tile===3)continue;
      branch(x,8,lean,h,2.3);
      if(pine){
        for(let k=0;k<11;k++){
          const t=.21+.078*k;
          const r=(1.1-t)*(23+random()*11);
          const cx=x+lean*t,cy=8+t*h;
          for(const s of [-1,1])spray(cx+r*s*.55,cy-r*.24,r*.58+2,.48+.42*t);
        }
      }else if(tropical && tile===1 && !side){
        // Wind-swept palm fronds rise out of the low broadleaf thickets.
        for(let k=0;k<10;k++){
          const span=(k%2?1:-1)*(13+random()*34),rise=4+random()*12;
          for(let j=0;j<=14;j++){
            const t=j/14;
            daub(x+lean+t*span,h-7+rise*Math.sin(3.25*t)-t*t*15,
              1.5+2*(1-t),2+3*Math.sin(t*Math.PI),.72+.22*random());
          }
        }
      }else{
        for(let k=0;k<9;k++){
          const t=.42+.068*k,dx=(k%2?-1:1)*(5+random()*19)*(1.23-t);
          const cy=8+t*h;
          branch(x+lean*(t-.15),cy-.15*h,dx+.15*lean,.15*h,1.4);
          spray(x+lean*t+dx,cy,(side?10:13)+random()*9,.46+.43*t);
        }
      }
    }
    for(let i=0;i<19;i++){
      const x=19+random()*90;
      spray(x,10+random()*24,11+random()*8,.33+.29*random());
      if(tile===3)spray(x,29+random()*28,9+random()*9,.38+.31*random());
    }
  }
  const map=new T.DataTexture(data,256,256);
  map.colorSpace=T.SRGBColorSpace;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

export function groveCards(capacity:number,pine:boolean,tropical:boolean){
  const xyz:number[]=[],uv:number[]=[],indices:number[]=[];
  function card(tile:number,angle:number,w:number,h:number,lean:number){
    const dx=Math.cos(angle),dz=Math.sin(angle),start=xyz.length/3;
    for(let j=0;j<2;j++)for(let i=0;i<2;i++){
      const x=(i*2-1)*w;
      xyz.push(dx*x-dz*j*lean,h*j-.27,dz*x+dx*j*lean);
      uv.push((tile%2+i)*.5,((tile>>1)+j)*.5);
    }
    indices.push(start,start+1,start+2,start+2,start+1,start+3);
  }
  card(0,0,1.14,1.48,.12);
  card(1,1.1,.99,1.74,-.09);
  card(2,2.14,1.08,1.35,.18);
  // Underplanting is sunk into the terrain with the stems so the contact
  // shadow hugs the hillside without a floating horizontal decal.
  card(3,.64,1.31,1.09,.31);
  card(3,2.37,1.24,.96,-.35);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  const map=foliage(pine,tropical);
  const material=new T.MeshBasicMaterial({map,side:T.DoubleSide,alphaTest:.35});
  material.addEventListener('dispose',()=>map.dispose());
  return new T.InstancedMesh(geometry,material,capacity);
}
