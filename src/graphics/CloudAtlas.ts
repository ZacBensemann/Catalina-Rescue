import * as THREE from 'three';

// Bake four soft density profiles once. R = light through the billow,
// G = edge scatter, B = rain streaks, A = optical thickness. All the cloud
// layers can use a single filtered texture read on a phone.
let pixels:Uint8Array|undefined;
const side=128;
function profiles(){
  const bytes=new Uint8Array(side*side*16);
  const noise=new Float32Array(128*128);
  let seed=4418;
  for(let i=0;i<noise.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    noise[i]=seed/4294967296-.5;
  }
  const fade=(v:number)=>v*v*(3-2*v);
  const sample=(x:number,y:number)=>noise[(x&127)+((y&127)<<7)];
  function n(x:number,y:number){
    const i=Math.floor(x),j=Math.floor(y);
    const fx=fade(x-i),fy=fade(y-j);
    return (sample(i,j)*(1-fx)+sample(i+1,j)*fx)*(1-fy)+(sample(i,j+1)*(1-fx)+sample(i+1,j+1)*fx)*fy;
  }
  const sat=(x:number)=>Math.max(0,Math.min(1,x));
  for(let k=0;k<4;k++){
    const ox=k%2*side,oy=(k>>1)*side;
    const density=new Float32Array(side*side);
    for(let y=0;y<side;y++)for(let x=0;x<side;x++){
      const u=(x+.5)/side*2-1,v=(y+.5)/side*2-1;
      const q=u*4+k*13,s=v*4+k*25;
      const noise=n(q,s)*.27+n(q*2.4,s*2.4)*.15+n(q*5,s*5)*.08+n(q*9,s*9)*.046+n(q*17,s*17)*.028;
      const r=Math.hypot(u,v);
      const flank=sat((.985-r)*8);
      density[x+y*side]=Math.max(0,.82-r+noise)*flank;
      const i=4*(ox+x+(oy+y)*side*2);
      bytes[i+2]=255*sat(.55+n(q*2,s*.2)*.54+n(q*8,s*.5)*.31+n(q*16,s)*.22);
    }
    for(let y=0;y<side;y++)for(let x=0;x<side;x++){
      const offset=x+y*side;
      const d=density[offset];
      const i=4*(ox+x+(oy+y)*side*2);
      if(d<=0)continue;
      const slope=d-(density[offset+side*2+1]??0);
      const shade=d-(density[offset+side*8+4]??0);
      const lit=.4+.55*y/side-.45*d+1.5*slope+.75*shade;
      bytes[i]=255*sat(lit);
      bytes[i+1]=255*(1-sat(d*3.7));
      bytes[i+3]=255*fade(sat(d*3.1));
    }
  }
  return bytes;
}

export function cloudAtlas(){
  pixels??=profiles();
  const atlas=new THREE.DataTexture(pixels,side*2,side*2);
  atlas.magFilter=THREE.LinearFilter;
  atlas.minFilter=THREE.LinearMipmapLinearFilter;
  atlas.generateMipmaps=true;
  atlas.needsUpdate=true;
  return atlas;
}
