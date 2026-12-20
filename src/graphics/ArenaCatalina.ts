import {BoxGeometry, BufferGeometry, Color, Float32BufferAttribute, Mesh, SphereGeometry, Vector3} from 'three';
import {mergeGeometries, mergeVertices} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {FormationPlane} from '../entities/FormationPlane.ts';
import {propellerBlades} from './Propeller.ts';

type Team='red'|'blue';

// Relief for the two engine faces and the glazed hood. These narrow strips
// share the opaque skin batch, including its lighting and fog.
function fittings(){
  const xyz:number[]=[],colors:number[]=[],indices:number[]=[];
  const dark=new Color(0x24323c),steel=new Color(0x75898d),edge=new Color(0xb5c4c4);
  function pair(a:Vector3,b:Vector3,color:Color,first=false){
    const k=xyz.length/3;
    xyz.push(a.x,a.y,a.z,b.x,b.y,b.z);
    colors.push(color.r,color.g,color.b,color.r,color.g,color.b);
    if(!first)indices.push(k-2,k,k-1,k-1,k,k+1);
  }
  for(const side of [-1,1]){
    // A bright rib at each head catches the sun beyond the dark crankcase.
    for(let i=0;i<14;i++){
      const angle=i*Math.PI/7,c=Math.cos(angle),s=Math.sin(angle);
      const point=(x:number,r:number,z:number)=>new Vector3(side*3.9+x*c-r*s,3.24+x*s+r*c,z);
      pair(point(-.046,.26,-4.32),point(.046,.26,-4.32),dark,true);
      pair(point(-.095,.62,-4.295),point(.095,.62,-4.295),steel);
      pair(point(-.1,.66,-4.31),point(.1,.66,-4.31),edge);
      pair(point(-.11,.758,-4.25),point(.11,.758,-4.25),dark);
    }
  }

  // Curved mullions follow the ellipsoid in FormationPlane, with the
  // exposed face of each band just above the faceted cockpit glass.
  function pane(a:number,t:number){
    const radius=Math.sqrt(1-t*t);
    return new Vector3(1.277*radius*Math.sin(a),1.22+.94*radius*Math.cos(a),-4.65+1.88*t);
  }
  for(const t of [-.56,.03,.61])for(let i=-6;i<=6;i++){
    const a=i*.264;
    pair(pane(a,t+.026),pane(a,t-.026),Math.abs(i)<4?edge:steel,i===-6);
  }
  for(const a of [-.76,0,.76])for(let i=0;i<=6;i++){
    const t=-.98+i*.143;
    pair(pane(a-.046,t),pane(a+.046,t),i<2?steel:edge,i===0);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(xyz,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// At 650 m a 720p view resolves about 23 pixels across the entire span.
// Keep the parasol wing, separated engine silhouettes, flying-boat hull
// and recognition bands in a single opaque mesh, without subpixel rotors.
function distantHull(band:number){
  const parts:BufferGeometry[]=[];
  const slate=0x476579,silver=0xd4e3e6;
  function add(g:BufferGeometry,paint:number,x:number,y:number,z:number){
    g.translate(x,y,z);
    g.deleteAttribute('uv');
    const rgb=new Float32Array(g.attributes.position.count*3),c=new Color(paint);
    for(let i=0;i<rgb.length;i+=3)c.toArray(rgb,i);
    g.setAttribute('color',new Float32BufferAttribute(rgb,3));
    parts.push(g);
  }
  const oval=(x:number,y:number,z:number)=>new SphereGeometry(1,8,4).scale(x,y,z);
  add(oval(1.52,1.37,9.45).rotateX(-.056),slate,0,.51,-.13);
  add(oval(1.34,.8,6.45),silver,0,-.49,-2.45);
  add(oval(1.23,.89,1.85),0x25445a,0,1.22,-4.65);
  add(new BoxGeometry(1.12,2.2,2.55),slate,0,2.09,-.9);
  add(new BoxGeometry(.36,2.66,2.47),slate,0,2.3,7.64);
  add(new BoxGeometry(.33,2,1.95),band,0,4.65,7.82);
  add(oval(4.67,.17,1.26),silver,0,3.38,7.55);
  const inner=band===0xe8a838?11.9:10.95;
  add(new BoxGeometry(2*inner,.55,4.05),slate,0,3.34,-1.1);
  for(const s of [-1,1]){
    add(new BoxGeometry(12.55-inner,.45,3.14),band,s*(inner+12.55)/2,3.34,-1.1);
    add(oval(.67,.48,1.96),silver,s*13,3.16,-1.1);
    add(oval(.98,.98,2.34),slate,s*3.9,3.24,-2.04);
    add(new BoxGeometry(1.61,1.61,.38),band,s*3.9,3.24,-4.05);
  }
  const hull=mergeGeometries(parts);
  hull.computeBoundingSphere();
  return hull;
}

function fleet(original:BufferGeometry){
  const neutral=mergeGeometries([original,fittings()]);
  neutral.computeBoundingSphere();
  // Use the existing recognition bands on both sides of the wings, the upper
  // fin and the engine rims. Navigation lights and national insignia keep
  // their own colours. Never write to the shared formation or wreck skin.
  function teamPaint(hex:number){
    const shape=neutral.clone();
    const {position,color}=shape.attributes;
    const tint=new Color(hex);
    // Move both copies of the inboard ring along FormationPlane's linear
    // wing taper, leaving a gap beyond the roundel bars at 10.70 metres.
    const inner=10.95;
    const taper=(span:number)=>1-.36*(span-6.75)/(13.14-6.75);
    const ratio=taper(inner)/taper(11.9);
    for(let i=0;i<original.attributes.position.count;i++){
      const x=Math.abs(position.getX(i)),y=position.getY(i),z=position.getZ(i);
      if(Math.abs(x-11.9)<.001){
        position.setXYZ(i,Math.sign(position.getX(i))*inner,3.34+(y-3.34)*ratio,-1.1+(z+1.1)*ratio);
      }
      const band=x>11.8 && x<12.6;
      const fin=z>6 && y>3.7 && x<.3;
      const ring=x>2.9 && x<4.9 && z<-3.88 && z>-4.22;
      if(!fin && (!(band||ring) || color.getX(i)<=color.getY(i)))continue;
      const light=band && y<3.3 ? .8 : 1;
      color.setXYZ(i,tint.r*light,tint.g*light,tint.b*light);
    }
    return shape;
  }
  const blades=mergeVertices(propellerBlades(1.94,3).deleteAttribute('uv'));
  blades.computeBoundingSphere();
  const red=0xf44236,blue=0x259cff;
  return {neutral,red:teamPaint(red),blue:teamPaint(blue),blades,
    distant:{neutral:distantHull(0xe8a838),red:distantHull(red),blue:distantHull(blue)}};
}

let shared:ReturnType<typeof fleet>|undefined;

/** Match peers keep the three-draw layout and independent engine motion
 * of FormationPlane, while sharing immutable arena-specific geometry. */
export class ArenaCatalina extends FormationPlane {
  private readonly hull:Mesh;
  private readonly skins:ReturnType<typeof fleet>;
  private team?:Team;
  private distant=false;

  constructor(){
    super();
    const [hull,left,right]=this.root.children as Mesh[];
    this.hull=hull;
    this.skins=shared??=fleet(hull.geometry);
    hull.geometry=this.skins.neutral;
    left.geometry=right.geometry=this.skins.blades;
  }

  override update(dt:number,throttle:number,team?:Team,rangeSquared=0){
    // A 100 m overlap prevents repeated swaps when aircraft fly in formation.
    const distant=rangeSquared>(this.distant?550*550:650*650);
    if(this.team!==team || this.distant!==distant){
      this.hull.geometry=(distant?this.skins.distant:this.skins)[team??'neutral'];
      this.root.children[1].visible=this.root.children[2].visible=!distant;
      this.team=team;
      this.distant=distant;
    }
    super.update(dt,throttle);
  }
}
