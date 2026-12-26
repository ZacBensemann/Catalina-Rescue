import * as T from 'three';
import type {PacificMap} from './PacificMaps';

type Point={x:number,z:number};
const smooth=T.MathUtils.smoothstep;

/** Islands along a mission corridor. Cut the navigation channel first, so
 * reversing a run doesn't shift its banks and each visible triangle is solid. */
export function makeRange(map:PacificMap,route:Point[],storm:boolean,noise:(x:number,y:number)=>number){
  const fjord=map==='fjord', jungle=map==='rift'||map==='spires';
  const phase={lagoon:14,reach:27,spires:61,rift:99,fjord:45,coral:80}[map];
  const size=13000,segs=256;
  const geo=new T.PlaneGeometry(size,size,segs,segs);
  geo.rotateX(-Math.PI/2);
  const pos=geo.attributes.position as T.BufferAttribute;
  const colors=new T.BufferAttribute(new Float32Array(pos.count*3),3);
  const cuts=route.slice(1).map((b,i)=>{
    const a=route[i],dx=b.x-a.x,dz=b.z-a.z;
    return {x:a.x,z:a.z,dx,dz,inv:1/Math.max(1,dx*dx+dz*dz)};
  });
  const wet=new T.Color(fjord?0x15473e:jungle?0x184928:0x465329);
  const sun=new T.Color(fjord?0x83a269:jungle?0x84ad3e:0xb1a952);
  const basalt=new T.Color(fjord?0x3c495a:jungle?0x474333:0x513e37);
  const seam=new T.Color(fjord?0x919fa6:jungle?0x998365:0xb3805f);
  const frost=new T.Color(0xf1f7ff),color=new T.Color(),rock=new T.Color();
  const peak=fjord?2230:map==='rift'?1780:map==='coral'?640:1470;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i);
    let d2=Infinity;
    for(const c of cuts){
      const u=x-c.x,v=z-c.z,t=T.MathUtils.clamp((u*c.dx+v*c.dz)*c.inv,0,1);
      d2=Math.min(d2,(u-t*c.dx)**2+(v-t*c.dz)**2);
    }
    const distance=Math.sqrt(d2);
    pos.setY(i,-14);
    if(distance>2600||distance<(storm?940:224))continue;
    const mass=noise(x*.00074+phase,z*.00087);
    const cut=noise(x*.0025,z*.0025+phase);
    const stone=noise(x*.006+phase,z*.006);
    const shore=(storm?965:238)+Math.max(0,.62-mass)*660+cut*145;
    const bank=smooth(distance,shore,shore+(jungle?410:780));
    const fade=(1-smooth(distance,1480,2550))*(1-smooth(Math.max(Math.abs(x),Math.abs(z)),5470,6440));
    const spine=1-Math.abs(cut-.48)*1.9;
    const range=smooth(mass,.21,.77)*(.6+.4*spine);
    const ledges=jungle?.18*smooth(range,.4,.49)+.17*smooth(range,.62,.68)+.65*range:range;
    const h=peak*fade*bank*(ledges*(.65+.72*stone)+.045)-14;
    pos.setY(i,h);
  }
  geo.computeVertexNormals();
  const crowns:T.Matrix4[]=[];
  const dummy=new T.Object3D();
  for(let i=0;i<pos.count;i++){
    const h=pos.getY(i),x=pos.getX(i),z=pos.getZ(i);
    const up=geo.attributes.normal.getY(i);
    const grain=noise(x*.008+phase,z*.01);
    const moss=smooth(up+.58*(grain-.5),jungle?.08:.29,jungle?.68:.84);
    const band=Math.sin(h*.05+grain*5+x*.009);
    rock.copy(basalt).lerp(seam,.24+.18*band+.19*grain);
    color.copy(wet).lerp(sun,grain**2).lerp(rock,1-moss);
    if(fjord)color.lerp(frost,smooth(h+grain*340+up*220,1040,1400));
    color.multiplyScalar(.69+grain*.64);
    colors.setXYZ(i,color.r,color.g,color.b);
    if(h<9||up<.48||moss<.48||grain<.31||(fjord&&h>720))continue;
    const radius=10+grain*18;
    dummy.position.set(x,h-radius*.12,z);
    dummy.scale.set(radius,fjord?radius*1.65:radius*.88,radius*.91);
    dummy.rotation.y=grain*21;dummy.updateMatrix();
    crowns.push(dummy.matrix.clone());
  }
  const index=geo.index!,faces:number[]=[];
  for(let i=0;i<index.count;i+=3){
    const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);
    if(Math.max(pos.getY(a),pos.getY(b),pos.getY(c))>-6)faces.push(a,b,c);
  }
  geo.setIndex(faces);
  geo.setAttribute('color',colors);
  return {geo,grid:{x:0,z:0,size,segs,pos},crowns};
}
