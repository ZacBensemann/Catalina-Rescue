import {BoxGeometry,CircleGeometry,Color,Float32BufferAttribute,Group,LOD,Mesh,MeshStandardMaterial,SphereGeometry,type BufferGeometry} from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// A single opaque draw at long range. The four silhouettes retain their
// characteristic span, wing kink, nose length, canopy, fin and paint.
export function silhouette(kind:string,section?:-1|1|2,fragment?:BufferGeometry[]){
  const corsair=kind==='corsair',zero=kind==='zero',mustang=kind==='mustang';
  const paint=mustang?0xc5cfd6:zero?0x17473e:corsair?0x183956:0x53634d;
  const span=mustang?5.65:zero?6:corsair?6.25:5.62;
  const tail=mustang?4.47:corsair?4.75:4.17;
  const parts:BufferGeometry[]=[];
  const recognition=new Set<BufferGeometry>();
  const char=0x322621;
  function add(part:BufferGeometry,x:number,y:number,z:number,tint=paint,batch=parts){
    part.translate(x,y,z);
    part.deleteAttribute('uv');
    const color=new Color(tint),rgb=new Float32Array(part.attributes.position.count*3);
    for(let i=0;i<rgb.length;i+=3)color.toArray(rgb,i);
    part.setAttribute('color',new Float32BufferAttribute(rgb,3));
    batch.push(part);
  }
  const oval=(x:number,y:number,z:number)=>new SphereGeometry(1,8,4).scale(x,y,z);
  const nose=mustang?-4.18:zero?-3.35:corsair?-3.98:-3.88;
  const end=tail+.94;
  const radius=corsair?.76:.59,length=(end-nose)/2,center=(end+nose)/2;
  const aft=section===2?fragment:parts;
  if(section===2){
    // The sphere's north pole faces aft. Both skins end on the same ring.
    const cut=2.8,angle=Math.acos((cut-center)/length),scale=Math.sin(angle);
    const hull=(start:number,arc:number,rings:number)=>new SphereGeometry(1,8,rings,0,2*Math.PI,start,arc)
      .rotateX(Math.PI/2).scale(radius,.71,length);
    add(hull(angle,Math.PI-angle,6),0,.1,center);
    add(hull(0,angle,3),0,.1,center,paint,aft);
    const cap=new CircleGeometry(scale,8).scale(radius,.71,1);
    add(cap.clone().rotateY(Math.PI),0,.1,cut,char,aft);
    add(cap,0,.1,cut,char);
  }else add(oval(radius,.71,length),0,.1,center);
  add(oval(.43,.55,1.06),0,.76,.87,0x32495a);
  const fin=new BoxGeometry(.17,1.55,1.02);
  if(!section)recognition.add(fin);
  add(fin,0,.99,tail+.18,paint,aft);
  add(oval(corsair?2.13:mustang?2.01:1.8,.12,.66),0,.39,tail,paint,aft);
  if(zero || corsair)add(oval(.72,.72,.88),0,.16,nose+.86);
  if(mustang)add(oval(.42,.46,.48),0,.18,nose+.43,0xb01a27);

  // [span station, height, chord, centre z]. Use a tapered prism per panel.
  const stations=corsair ? [[0,-.08,2.61,-.55],[2,-.63,2.61,-.55],[5.7,.15,1.4,-.24],[span,.26,.3,-.2]]
    : [[0,-.23,2.55,-.45],[span*.76,.13,mustang?1.52:1.67,-.36],[span*.95,.22,mustang?1.25:.96,-.3],[span,.24,.29,-.29]];
  function wingPanel(sign:number,inner:number[],outer:number[],tint=paint,batch=parts){
    const panel=new BoxGeometry();
    const pos=panel.attributes.position;
    for(let j=0;j<pos.count;j++){
      const [x,y,chord,z]=pos.getX(j)*sign>0?outer:inner;
      pos.setXYZ(j,x*sign,y+pos.getY(j)*chord*.11,z+pos.getZ(j)*chord);
    }
    panel.computeVertexNormals();
    add(panel,0,0,0,tint,batch);
  }
  for(const sign of [-1,1])for(let i=1;i<stations.length;i++){
    const inner=stations[i-1],outer=stations[i];
    if(!section && i===(corsair?2:1)){
      // Match the 348..536 wing texture stations without an overlay mesh.
      // Keep the existing Corsair kink just inboard of the recognition band.
      const at=(u:number)=>inner.map((v,k)=>v+(outer[k]-v)*(u*span-inner[0])/(outer[0]-inner[0]));
      const start=at(348/1024),end=at(536/1024);
      wingPanel(sign,inner,start);
      wingPanel(sign,start,end);
      recognition.add(parts[parts.length-1]);
      wingPanel(sign,end,outer);
    }else if(section===sign && i===1){
      // Split inboard of the Corsair kink. The short dark panels close
      // both torn edges without changing the taper or dihedral.
      const at=(x:number)=>inner.map((v,k)=>v+(outer[k]-v)*x/outer[0]);
      const seam=at(1.5),left=at(1.32),right=at(1.68);
      wingPanel(sign,inner,left);
      wingPanel(sign,left,seam,char);
      wingPanel(sign,seam,right,char,fragment);
      wingPanel(sign,right,outer,paint,fragment);
    }else wingPanel(sign,inner,outer,paint,section===sign?fragment:parts);
  }
  const geometry=mergeGeometries(parts);
  if(recognition.size){
    const ranges:number[]=[];
    let offset=0;
    for(const part of parts){
      const end=offset+part.attributes.position.count;
      if(recognition.has(part))ranges.push(offset,end);
      offset=end;
    }
    geometry.userData.fighterBands=ranges;
  }
  geometry.computeBoundingSphere();
  return new Mesh(geometry,new MeshStandardMaterial({vertexColors:true,roughness:.55}));
}

export function fracturedFighter(kind:string,section:-1|1|2){
  const root=new Group(),debris=new Group(),fragment:BufferGeometry[]=[];
  const body=silhouette(kind,section,fragment);
  const panel=mergeGeometries(fragment);
  panel.computeBoundingBox();
  panel.boundingBox!.getCenter(debris.position);
  panel.center();
  panel.computeBoundingSphere();
  root.name=kind;
  root.add(body);
  debris.add(new Mesh(panel,body.material));
  return {
    root,debris,
    update(_dt:number,_throttle:number){ /* No moving parts on the silhouette. */ },
    disposeFracture(){
      root.removeFromParent();
      debris.removeFromParent();
      body.geometry.dispose();
      panel.dispose();
      body.material.dispose();
    }
  };
}

const cache=new WeakMap<Group,ReturnType<typeof silhouette>>();

export function fighterLOD(template:Group):Group {
  let distant=cache.get(template);
  if(!distant){
    distant=silhouette(template.name);
    cache.set(template,distant);
    // Mission disposal still visits the hidden template even if every pilot
    // has changed aircraft and the last proxy has left the scene.
    const {geometry,material}=distant;
    const skin=template.children.find(child=>child instanceof Mesh);
    if(skin)skin.geometry.addEventListener('dispose',()=>{
      if(cache.get(template)!==distant)return;
      geometry.dispose();
      material.dispose();
      cache.delete(template);
    });
  }
  const root=new Group(),lod=new LOD(),detail=template.clone(),proxy=distant.clone();
  root.name=template.name;
  detail.visible=true;
  proxy.visible=false;
  lod.addLevel(detail,0);
  // Three measures from the active camera and respects zoom, so a kill cam
  // approaching a distant attacker also restores the full airframe.
  lod.addLevel(proxy,650,100/650);
  root.add(lod);
  return root;
}

export function fighterDetail(root:Group):Group {
  const lod=root.children[0];
  return lod instanceof LOD ? lod.levels[0].object as Group : root;
}
