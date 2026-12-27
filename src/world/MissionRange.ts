import * as T from 'three';
import type {PacificMap} from './PacificMaps';
import type {Passage} from '../game/NatureRoutes.ts';

type Point=Pick<Passage,'x'|'z'|'maneuver'>;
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
  function channelDistance(x:number,z:number){
    let d2=Infinity;
    for(const c of cuts){
      const u=x-c.x,v=z-c.z,t=T.MathUtils.clamp((u*c.dx+v*c.dz)*c.inv,0,1);
      d2=Math.min(d2,(u-t*c.dx)**2+(v-t*c.dz)**2);
    }
    return Math.sqrt(d2);
  }
  const clear=storm?940:224;
  // Frame open manoeuvres with broken spurs. Follow the local track in
  // either direction so the outside wall rises on the far side of a turn.
  const passes=storm?[]:route.flatMap((g,i)=>{
    if(!g.maneuver)return [];
    const a=route[i-1]??g,b=route[i+1]??g;
    const length=Math.max(1,Math.hypot(b.x-a.x,b.z-a.z));
    const turn=g.maneuver==='left'?1:g.maneuver==='right'?-1:0;
    const pitch=g.maneuver==='climb'?1:g.maneuver==='dive'?-1:0;
    return [{x:g.x,z:g.z,nx:(b.x-a.x)/length,nz:(b.z-a.z)/length,turn,pitch}];
  });
  const relief=passes.length?new Float32Array(pos.count):null;
  // Keep even the nearest corner of a raised triangle outside the channel.
  const toe=clear+Math.SQRT2*size/segs;
  const wet=new T.Color(fjord?0x15473e:jungle?0x184928:0x465329);
  const sun=new T.Color(fjord?0x83a269:jungle?0x84ad3e:0xb1a952);
  const understory=new T.Color(fjord?0x185637:jungle?0x186633:0x387230);
  const newGrowth=new T.Color(fjord?0x57854b:jungle?0x74a738:0x89a73f);
  const leaves=new T.Color();
  const basalt=new T.Color(fjord?0x3c495a:jungle?0x474333:0x513e37);
  const seam=new T.Color(fjord?0x919fa6:jungle?0x998365:0xb3805f);
  const frost=new T.Color(0xf1f7ff),color=new T.Color(),rock=new T.Color();
  const peak=fjord?2230:map==='rift'?1780:map==='coral'?640:1470;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i);
    const distance=channelDistance(x,z);
    pos.setY(i,-14);
    if(distance>2600||distance<clear)continue;
    const mass=noise(x*.00074+phase,z*.00087);
    const cut=noise(x*.0025,z*.0025+phase);
    const stone=noise(x*.006+phase,z*.006);
    const shore=(storm?965:238)+Math.max(0,.62-mass)*660+cut*145;
    const bank=smooth(distance,shore,shore+(jungle?410:780));
    const fade=(1-smooth(distance,1480,2550))*(1-smooth(Math.max(Math.abs(x),Math.abs(z)),5470,6440));
    const spine=1-Math.abs(cut-.48)*1.9;
    const range=smooth(mass,.21,.77)*(.6+.4*spine);
    const ledges=jungle?.18*smooth(range,.4,.49)+.17*smooth(range,.62,.68)+.65*range:range;
    let h=peak*fade*bank*(ledges*(.65+.72*stone)+.045)-14;
    if(relief && distance>toe && distance<960){
      const original=h;
      for(const p of passes){
        const dx=x-p.x,dz=z-p.z,along=dx*p.nx+dz*p.nz;
        const right=dz*p.nx-dx*p.nz,side=Math.sign(right);
        if(Math.abs(along)>610||Math.abs(right)>980)continue;
        // Climbing passes rise ahead of the pilot. A dive begins between
        // high crags and runs out onto low terraces, exposing the next gate.
        const summit=115*p.pitch+side*(92+160*(cut-.5));
        const shoulder=1-smooth(Math.abs(along-summit),0,420);
        const end=(1-smooth(Math.abs(along),265,610))*(1-smooth(Math.abs(right),730,980));
        const lip=toe+22+105*(stone-.42)+46*Math.abs(Math.sin(along*.018+phase+side));
        const cliff=smooth(distance,Math.max(toe,lip),lip+138+92*cut);
        const shelf=.76*cliff+.24*smooth(cliff,.58,.68);
        const fins=1-Math.abs(Math.sin(along*.021+side*phase+stone*4+distance*.004));
        const crown=(.48+.52*shoulder)*(.69+.44*stone+.23*fins);
        const ridge=(250+peak*.39)*(1+.31*side*p.turn+.16*p.pitch*along/350)*crown;
        h=Math.max(h,ridge*end*shelf*(1-smooth(distance,510,960))*fade-14);
      }
      relief[i]=smooth(h-original,0,85);
    }
    pos.setY(i,h);
  }
  geo.computeVertexNormals();
  const crowns:T.Matrix4[]=[];
  const dummy=new T.Object3D();
  const step=size/segs,stride=segs+1;
  const scatter=(n:number)=>{
    const t=Math.sin(n*78.233+phase)*43758.5453;
    return t-Math.floor(t);
  };
  for(let i=0;i<pos.count;i++){
    const h=pos.getY(i),x=pos.getX(i),z=pos.getZ(i);
    const up=geo.attributes.normal.getY(i);
    const grain=noise(x*.008+phase,z*.01);
    const moss=smooth(up+.58*(grain-.5),jungle?.08:.29,jungle?.68:.84);
    const band=Math.sin(h*.05+grain*5+x*.009);
    rock.copy(basalt).lerp(seam,.24+.18*band+.19*grain);
    color.copy(wet).lerp(sun,grain**2).lerp(rock,1-moss);
    if(relief?.[i]){
      // Sloping strata and cool recessed gullies on the new cliff faces.
      // Use the same normals as the rendered triangles for aspect shading.
      const exposure=relief[i]*(1-smooth(up,.24,.76));
      const layer=Math.sin(h*.029+x*.008-z*.012+grain*3);
      rock.copy(basalt).lerp(seam,.14+.49*smooth(layer,.2,1));
      const aspect=geo.attributes.normal.getX(i)*.54-geo.attributes.normal.getZ(i)*.78;
      color.lerp(rock,exposure).multiplyScalar(1+exposure*(.21*aspect-.14*layer));
    }
    // Connected patches beneath the individual crowns keep distant slopes
    // green. Follow local hollows and stream banks, leaving bare cliffs,
    // snow and the wet rock at the waterline exposed.
    let grove=0;
    const col=i%stride,row=Math.floor(i/stride);
    const wooded=h>=9 && up>=.48 && (!fjord||h<=720) && col>0 && row>0 && col<segs && row<segs;
    if(wooded){
      const hollow=(pos.getY(i-1)+pos.getY(i+1)+pos.getY(i-stride)+pos.getY(i+stride))*.25-h;
      const bank=1-smooth(h,36,165);
      const shelter=smooth(hollow,-6,26);
      const patch=.5+.26*Math.sin(x*.014+z*.007+phase)+.24*Math.cos(z*.021-x*.005+grain*3);
      grove=smooth(moss,.31,.74)*(.22+.38*patch+.21*shelter+.19*bank);
      leaves.copy(understory).lerp(newGrowth,smooth(grain+.23*patch-.2*shelter,.28,.9));
      color.lerp(leaves,grove).multiplyScalar(1-.27*grove*shelter);
    }
    if(fjord)color.lerp(frost,smooth(h+grain*340+up*220,1040,1400));
    color.multiplyScalar(.69+grain*.64);
    colors.setXYZ(i,color.r,color.g,color.b);
    if(!wooded||moss<.48||grain<.31)continue;
    // Vary the centre of each small stand. Pull neighbouring trees together
    // but keep a single sample within ±.45 cells of each original vertex.
    // A 360 m LOD diameter then spans <8 grid intervals even with jitter.
    const block=(row>>1)*stride+(col>>1);
    const offset=(axis:number,salt:number)=>.45*Math.tanh(
      1.24*(.5-(axis&1))+2*(scatter(block+salt)-.5)+1.45*(scatter(i+salt*3)-.5));
    const dx=offset(col,31),dz=offset(row,57);
    const a=i-(dx<0?1:0)-(dz<0?stride:0),b=a+stride;
    const u=dx<0?dx+1:dx,v=dz<0?dz+1:dz;
    // Match PlaneGeometry's diagonal and the collision height sampler.
    const base=u+v<=1
      ?pos.getY(a)*(1-u-v)+pos.getY(a+1)*u+pos.getY(b)*v
      :pos.getY(b+1)*(u+v-1)+pos.getY(b)*(1-u)+pos.getY(a+1)*(1-v);
    if(base<9||(fjord&&base>720))continue;
    // One broad, irregular stand per eligible site. Spread the foliage along
    // the contour instead of spawning more instances or raising the skyline.
    const sizeAtSite=(10+grain*18)*(.69+.53*scatter(i+19));
    const radius=Math.min(41,sizeAtSite*(1+.92*grove));
    const tx=x+dx*step,tz=z+dz*step;
    if(channelDistance(tx,tz)<clear+1.8*radius)continue;
    dummy.position.set(tx,base-radius*.12,tz);
    dummy.scale.set(radius,sizeAtSite*(fjord?1.65:.88),radius*(.91-.19*grove));
    const turn=scatter(i+7);
    dummy.rotation.y=up>.96?turn*Math.PI*2:
      Math.atan2(geo.attributes.normal.getX(i),geo.attributes.normal.getZ(i))+.82*(turn-.5);
    dummy.updateMatrix();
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
