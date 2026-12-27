import {DataTexture,LinearFilter,LinearMipmapLinearFilter,SRGBColorSpace} from 'three';
import type {PacificMap} from './PacificMaps.ts';

/** One mipmapped sheet per near forest. Two dense understory patches below
 * four branching sprays. Write in texture coordinates with Y growing up. */
export function canopyLeaves(map:PacificMap,seed:number){
  const pine=map==='fjord', cycad=map==='spires';
  const pixels=new Uint8Array(512*512*4);
  let state=3719+seed;
  const random=()=>((state=Math.imul(state,1664525)+1013904223)>>>0)/4294967296;
  for(let p=0;p<pixels.length;p+=4){
    // Retain green in clear pixels so mipmaps do not outline leaves in black.
    pixels[p]=26; pixels[p+1]=67; pixels[p+2]=39;
    pixels[p+3]=p<512*256*4?255:0;
  }

  // Paint a tapered blade with an off-centre midrib and two differently
  // lit halves. Clip each stroke to its own tile including a filtering gutter.
  let x0=0,x1=511,y0=0,y1=255;
  function blade(x:number,y:number,dx:number,dy:number,width:number,light:number,warm:number){
    const inv=1/Math.hypot(dx,dy),across=inv/width;
    const left=Math.max(x0,Math.floor(Math.min(x,x+dx)-width));
    const right=Math.min(x1,Math.ceil(Math.max(x,x+dx)+width));
    const bottom=Math.max(y0,Math.floor(Math.min(y,y+dy)-width));
    const top=Math.min(y1,Math.ceil(Math.max(y,y+dy)+width));
    const red=(pine?49:68)+warm*26,green=(pine?108:124)+warm*12,blue=(pine?68:56)-warm*14;
    for(let v=bottom;v<=top;v++)for(let u=left;u<=right;u++){
      const t=((u-x)*dx+(v-y)*dy)*inv*inv;
      if(t<=0 || t>=1)continue;
      const side=((u-x)*dy-(v-y)*dx)*across+.09*t;
      if(Math.abs(side)>4*t*(1-t))continue;
      const gain=light*(.74+.22*t+(Math.abs(side)<.075?.32:side>0?.17:0));
      const i=(v*512+u)*4;
      pixels[i]=red*gain;
      pixels[i+1]=green*gain;
      pixels[i+2]=blue*gain;
      pixels[i+3]=255;
    }
  }

  function twig(x:number,y:number,dx:number,dy:number,light:number){
    const n=pine?15:cycad?12:7;
    const warm=random()-.38;
    blade(x,y,dx,dy,2,light,warm+.45);
    for(let k=0;k<n;k++){
      const t=.04+.83*k/n;
      for(const side of [-1,1]){
        const reach=(.86+.32*random())*(1-.43*t);
        const along=(pine?.16:cycad?.11:.21)*reach;
        const across=side*(pine?.13:cycad?.26:.175)*reach;
        const start=t+random()*.035;
        blade(x+dx*start,y+dy*start,dx*along-dy*across,dy*along+dx*across,
          (pine?3.6:cycad?4.2:9.5)*reach,light*(.81+.23*t+.21*random()),warm+.24*t);
      }
    }
    blade(x+dx*.8,y+dy*.8,dx*.24,dy*.24,pine?3:7,light*1.17,warm+.22);
  }

  // Layer darker boughs first. These tiles cover the closed body from
  // above and below, without projecting a vertical wall through a flat UV.
  for(let i=0;i<126;i++){
    const a=random()*Math.PI*2, length=60+random()*57;
    twig(random()*560-24,random()*304-24,length*Math.cos(a),length*Math.sin(a),.46+.49*i/126);
  }
  y0=260; y1=507;
  for(let tile=0;tile<4;tile++){
    x0=tile*128+4; x1=x0+119;
    const x=x0+60;
    const lean=random()*22-11;
    for(let j=0;j<4;j++){
      const side=(tile+j)%2?1:-1;
      twig(x,260+j*19,side*(28+random()*15),97+random()*40,.75+.063*j);
    }
    twig(x,260,lean,222,1.08);
  }
  const texture=new DataTexture(pixels,512,512);
  texture.name='Canopy sprays';
  texture.colorSpace=SRGBColorSpace;
  texture.generateMipmaps=true;
  texture.minFilter=LinearMipmapLinearFilter;
  texture.magFilter=LinearFilter;
  texture.needsUpdate=true;
  return texture;
}
