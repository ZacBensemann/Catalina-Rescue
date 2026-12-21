import {BoxGeometry,Color,Float32BufferAttribute,Group,LOD,Mesh,MeshStandardMaterial,SphereGeometry,type BufferGeometry} from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// A single opaque draw at long range. The four silhouettes retain their
// characteristic span, wing kink, nose length, canopy, fin and paint.
function silhouette(kind:string){
  const corsair=kind==='corsair',zero=kind==='zero',mustang=kind==='mustang';
  const paint=mustang?0xc5cfd6:zero?0x17473e:corsair?0x183956:0x53634d;
  const span=mustang?5.65:zero?6:corsair?6.25:5.62;
  const tail=mustang?4.47:corsair?4.75:4.17;
  const parts:BufferGeometry[]=[];
  function add(part:BufferGeometry,x:number,y:number,z:number,tint=paint){
    part.translate(x,y,z);
    part.deleteAttribute('uv');
    const color=new Color(tint),rgb=new Float32Array(part.attributes.position.count*3);
    for(let i=0;i<rgb.length;i+=3)color.toArray(rgb,i);
    part.setAttribute('color',new Float32BufferAttribute(rgb,3));
    parts.push(part);
  }
  const oval=(x:number,y:number,z:number)=>new SphereGeometry(1,8,4).scale(x,y,z);
  const nose=mustang?-4.18:zero?-3.35:corsair?-3.98:-3.88;
  const end=tail+.94;
  add(oval(corsair?.76:.59,.71,(end-nose)/2),0,.1,(end+nose)/2);
  add(oval(.43,.55,1.06),0,.76,.87,0x32495a);
  add(new BoxGeometry(.17,1.55,1.02),0,.99,tail+.18);
  add(oval(corsair?2.13:mustang?2.01:1.8,.12,.66),0,.39,tail);
  if(zero || corsair)add(oval(.72,.72,.88),0,.16,nose+.86);
  if(mustang)add(oval(.42,.46,.48),0,.18,nose+.43,0xb01a27);

  // [span station, height, chord, centre z]. Use a tapered prism per panel.
  const stations=corsair ? [[0,-.08,2.61,-.55],[2,-.63,2.61,-.55],[5.7,.15,1.4,-.24],[span,.26,.3,-.2]]
    : [[0,-.23,2.55,-.45],[span*.76,.13,mustang?1.52:1.67,-.36],[span*.95,.22,mustang?1.25:.96,-.3],[span,.24,.29,-.29]];
  for(const sign of [-1,1])for(let i=1;i<stations.length;i++){
    const panel=new BoxGeometry();
    const pos=panel.attributes.position;
    for(let j=0;j<pos.count;j++){
      const [x,y,chord,z]=stations[pos.getX(j)*sign>0?i:i-1];
      pos.setXYZ(j,x*sign,y+pos.getY(j)*chord*.11,z+pos.getZ(j)*chord);
    }
    panel.computeVertexNormals();
    add(panel,0,0,0);
  }
  const geometry=mergeGeometries(parts);
  geometry.computeBoundingSphere();
  return new Mesh(geometry,new MeshStandardMaterial({vertexColors:true,roughness:.55}));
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
