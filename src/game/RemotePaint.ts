import {BufferGeometry,Color,Group,Mesh,MeshStandardMaterial} from 'three';
import {fighterBands,remotePanel} from '../entities/LandPlane.ts';
import {remoteMitchellSkin} from '../entities/Mitchell.ts';
import {liveries,type Livery} from './Livery.ts';

// Exact matches only. Glass, recognition bands, insignia and navigation
// lights keep their original colours, including on the far silhouettes.
const coats={
  spitfire:[0x53634d,0x9c3528],corsair:[0x183956,0xe9e8d6],
  mustang:[0xc5cfd6,0xb01a27],zero:[0x17473e,0xc2cabd],
};
type Fighter=keyof typeof coats;
type Team=keyof typeof fighterBands;
function repaint(source:BufferGeometry,kind:Fighter|undefined,paint?:Livery,team?:Team){
  const geometry=source.clone(),colors=geometry.attributes.color;
  const ranges=source.userData.fighterBands as number[]|undefined;
  if(team && ranges){
    const tint=new Color(fighterBands[team]);
    for(let k=0;k<ranges.length;k+=2){
      for(let i=ranges[k];i<ranges[k+1];i++)colors.setXYZ(i,tint.r,tint.g,tint.b);
    }
  }
  if(!paint)return geometry;
  const [base,trim]=kind?coats[kind]:[0x476579,0xd4e3e6];
  const primary=new Color(paint.primary),accent=new Color(paint.accent),sample=new Color();
  const slate=new Color(base),edge=new Color(0xc7dce5);
  for(let i=0;i<colors.count;i++){
    sample.fromBufferAttribute(colors,i);
    const hex=sample.getHex();
    if(hex===base)sample.copy(primary);
    else if(hex===trim)sample.copy(accent);
    else if(!kind){
      // Preserve baked shadow strength on the pylon, hull and parasol wing.
      const shade=sample.b/slate.b;
      if(Math.abs(sample.r-shade*slate.r)<1e-5 && Math.abs(sample.g-shade*slate.g)<1e-5)
        sample.copy(primary).multiplyScalar(shade);
      else{
        // The leading edge and lower boat hull include a silver highlight.
        const s=(sample.r*edge.b-sample.b*edge.r)/(slate.r*edge.b-slate.b*edge.r);
        const e=(sample.b-s*slate.b)/edge.b;
        if(s<=0 || e<0 || s+e>1.001 || Math.abs(sample.g-s*slate.g-e*edge.g)>1e-5)continue;
        sample.copy(primary).lerp(edge,e/(s+e)).multiplyScalar(s+e);
      }
    }else continue;
    colors.setXYZ(i,sample.r,sample.g,sample.b);
  }
  return geometry;
}

type Asset=BufferGeometry|MeshStandardMaterial;
type Entry={asset:Asset,refs:number};
const assets=new WeakMap<Asset,Map<string,Entry>>();
type Binding={id:string,requested?:string,team?:Team,hull?:Mesh,skin?:BufferGeometry,release:Array<()=>void>};
const bindings=new WeakMap<Group,Binding>();

// Templates outlive the pilots. Keep variants only for the time a pilot is
// using them, sharing one pair of textures across all identical fighters.
function variant<A extends Asset>(binding:Binding,source:A,create:()=>A):A{
  let variants=assets.get(source);
  if(!variants)assets.set(source,variants=new Map());
  const id=binding.id;
  let entry=variants.get(id);
  if(!entry)variants.set(id,entry={asset:create(),refs:0});
  entry.refs++;
  binding.release.push(()=>{
    if(--entry.refs)return;
    variants.delete(id);
    if(entry.asset instanceof MeshStandardMaterial)entry.asset.map?.dispose();
    entry.asset.dispose();
  });
  return entry.asset as A;
}

export function disposeRemotePaint(root:Group){
  const binding=bindings.get(root);
  if(!binding)return;
  bindings.delete(root);
  for(const release of binding.release)release();
}

export function paintRemote(root:Group,id?:string,team?:Team){
  const current=bindings.get(root);
  const kind=Object.hasOwn(coats,root.name)?root.name as Fighter:undefined;
  if(!kind)team=undefined;
  // ArenaCatalina can swap its hull independently for a team or LOD change.
  if(current && current.requested===id && current.team===team && current.hull?.geometry===current.skin)return;
  if(current)disposeRemotePaint(root);
  const paint=id && id!=='stock'?liveries.find(item=>item.id===id):undefined;
  if(!paint && !team)return;
  const binding:Binding={id:(paint?.id??'stock')+(team??''),requested:id,team,release:[]};
  bindings.set(root,binding);
  const mitchell=root.name==='mitchell';
  root.traverse(mesh=>{
    if(!(mesh instanceof Mesh))return;
    if(mitchell?mesh.name!=='Mitchell airframe':!kind && mesh!==root.children[0])return;
    const material=mesh.material as MeshStandardMaterial;
    const panel=material.userData.airframePanel;
    const coat=material.userData.remoteCoat as 'primary'|'accent'|undefined;
    if(kind && panel){
      const skin=variant(binding,material,()=>remotePanel(kind,panel==='wing',paint,team));
      mesh.material=skin;
      binding.release.push(()=>{if(mesh.material===skin)mesh.material=material;});
    }else if(kind && coat && paint){
      // Formation fighters keep their solid trim separate from the panels.
      const skin=variant(binding,material,()=>{
        const trim=material.clone();
        trim.color.setHex(paint[coat]);
        return trim;
      });
      mesh.material=skin;
      binding.release.push(()=>{if(mesh.material===skin)mesh.material=material;});
    }else if(mesh.geometry.attributes.color && (paint || mesh.geometry.userData.fighterBands)){
      const source:BufferGeometry=mesh.geometry;
      const skin=variant(binding,source,()=>mitchell && paint
        ?remoteMitchellSkin(source,paint):repaint(source,kind,paint,team));
      mesh.geometry=skin;
      binding.release.push(()=>{if(mesh.geometry===skin)mesh.geometry=source;});
      if(!kind){binding.hull=mesh;binding.skin=skin;}
    }
  });
}
