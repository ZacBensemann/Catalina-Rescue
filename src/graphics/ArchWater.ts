import * as T from 'three';
import type {Passage} from '../game/NatureRoutes.ts';

// One atlas for the course. A texel covers 3m of sea, with room for a soft
// shadow beyond the furthest rock on each side of the passage.
const width=272,height=160,scale=3,columns=4;

function waterline(geometry:T.BufferGeometry,dist:Float32Array){
  dist.fill(Infinity);
  const pos=geometry.attributes.position,index=geometry.index!;
  const cut=new Float32Array(4);
  function edge(a:number,b:number,n:number){
    const ay=pos.getY(a),by=pos.getY(b);
    if((ay<0)===(by<0))return n;
    const t=ay/(ay-by);
    cut[n]=width/2-.5+T.MathUtils.lerp(pos.getX(a),pos.getX(b),t)/scale;
    cut[n+1]=height/2-.5+T.MathUtils.lerp(pos.getZ(a),pos.getZ(b),t)/scale;
    return n+2;
  }
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
    if(Math.min(pos.getY(a),pos.getY(b),pos.getY(c))>=0)continue;
    let count=edge(a,b,0);
    count=edge(b,c,count);
    if(edge(c,a,count)!==4)continue;
    // The nearest segment wins even where a stack overlaps the main cliff.
    const [x,z,u,v]=cut,dx=u-x,dz=v-z;
    const inv=1/Math.max(.00001,dx*dx+dz*dz);
    const x0=Math.max(0,Math.ceil(Math.min(x,u)-10)),x1=Math.min(width-1,Math.max(x,u)+10);
    const z0=Math.max(0,Math.ceil(Math.min(z,v)-10)),z1=Math.min(height-1,Math.max(z,v)+10);
    for(let j=z0;j<=z1;j++)for(let k=x0;k<=x1;k++){
      const f=T.MathUtils.clamp(((k-x)*dx+(j-z)*dz)*inv,0,1);
      const slot=j*width+k;
      dist[slot]=Math.min(dist[slot],(k-x-dx*f)**2+(j-z-dz*f)**2);
    }
  }
}

/** Sea-level contact only. The ocean depth buffer breaks the foam as waves
 * pass through it. No per-frame work or additional flight obstacles. */
export function archWater(gates:Passage[],rocks:T.BufferGeometry[]){
  const w=width*columns,h=height*Math.ceil(gates.length/columns);
  const data=new Uint8Array(w*h*4),dist=new Float32Array(width*height);
  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  gates.forEach((g,i)=>{
    waterline(rocks[i],dist);
    const left=(i%columns)*width,top=Math.floor(i/columns)*height;
    for(let j=0;j<dist.length;j++){
      if(dist[j]>=100)continue;
      const x=j%width,z=Math.floor(j/width),d=Math.sqrt(dist[j]);
      const n=.5+.25*Math.sin(x*.69+z*.31+i)+.25*Math.sin(z*2.43-x*1.71);
      const wash=1-T.MathUtils.smoothstep(d,.25,.9+1.8*n);
      const p=((top+z)*w+left+x)*4;
      data[p]=6+wash*182;
      data[p+1]=42+wash*192;
      data[p+2]=49+wash*184;
      data[p+3]=(1-d/10)**2*(119+wash*n*90);
    }
    for(const [s,t] of [[0,0],[0,1],[1,1],[1,0]]){
      const x=(s-.5)*width*scale,z=(t-.5)*height*scale;
      positions.push(g.x+x*g.nz+z*g.nx,.65,g.z-x*g.nx+z*g.nz);
      uv.push((left+s*width)/w,(top+t*height)/h);
    }
    const a=i*4;
    indices.push(a,a+1,a+2,a,a+2,a+3);
  });
  const map=new T.DataTexture(data,w,h);
  map.colorSpace=T.SRGBColorSpace;
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,alphaTest:.005}));
  mesh.name='Canyon tidal wash';
  return mesh;
}
