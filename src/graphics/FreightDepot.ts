import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** A floating cargo pontoon on the edge of the taxi circle. Its loader,
 * shed, cargo, boarding rails and timber decking share one opaque draw. */
function pontoon(){
  const pieces:T.BufferGeometry[]=[];
  const grey=0x667b7d,cream=0xffebbb,rubber=0x152636,orange=0xd66926;
  const add=(geometry:T.BufferGeometry,tint:number)=>{
    const color=new T.Color(tint),rgb=new Float32Array(geometry.attributes.position.count*3);
    for(let i=0;i<rgb.length;i+=3)color.toArray(rgb,i);
    geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
    pieces.push(geometry);
  };
  function box(x:number,y:number,z:number,width:number,height:number,depth:number,tint:number,tilt=0){
    add(new T.BoxGeometry(width,height,depth).rotateZ(tilt).translate(x,y,z),tint);
  }
  box(0,.06,0,11,1.85,23,rubber);
  for(let j=0;j<24;j++)box(0,1.06,j-11.5,11.2,.22,.96,j%2?0x987854:0xaa8b61);
  for(const side of [-1,1]){
    for(let j=-10;j<=10;j+=4){
      add(new T.TorusGeometry(.56,.22,5,12).rotateY(Math.PI/2).translate(side*5.62,.65,j),rubber);
      box(side*5.16,1.66,j,.24,1.3,.24,cream);
    }
    box(side*5.16,2.24,0,.15,.15,20.1,grey);
    box(side*2.2,5.95,-7,4.95,.27,6.6,0x90382f,-side*.31);
    box(side*4.06,4.13,-7,.14,1.08,4.5,0x1f4051);
    box(side*2.45,4.12,-4.28,2.3,1.12,.15,0x1b4653);
    box(side*1.74,2.22,9,2.85,2.1,3.44,0xd69549);
    for(let i of [-1,1])box(side*1.74+i*.91,2.22,9,.12,2.22,3.53,0x615131);
  }
  box(0,3.26,-7,8,4.15,5.4,cream);
  box(0,2.84,-4.26,1.6,3.3,.15,grey);
  // Crane boom, counterweight, hanging cable and hook.
  box(2.5,5.5,2,1.35,8.75,1.6,orange);
  box(-1.4,11.2,2,13.8,.68,.7,0xe9a62b,-.41);
  box(4,8.42,2,2.7,1.95,2.4,grey);
  box(-7.55,9.08,2,.13,9.19,.13,rubber);
  add(new T.TorusGeometry(.45,.125,5,10).translate(-7.55,4.12,2),orange);
  box(-2,2.45,-.74,3.84,2.53,3.36,0x924b2f);
  box(-2,2.46,1.69,3.88,2.53,1.31,0x3c6358);
  const hull=mergeGeometries(pieces);
  for(const g of pieces)g.dispose();
  return hull;
}

export function freightPier(){
  const group=new T.Group();
  const deck=new T.Mesh(pontoon(),new T.MeshStandardMaterial({vertexColors:true,roughness:.78}));
  deck.position.x=70;
  group.add(deck);
  const material=new T.MeshBasicMaterial({color:0xffb736,toneMapped:false});
  const zone=new T.Mesh(new T.RingGeometry(78.5,80,72).rotateX(-Math.PI/2),material);
  zone.position.y=2.3;
  group.add(zone);
  const beacon=new T.Mesh(new T.OctahedronGeometry(5),material);
  beacon.scale.y=1.55;
  group.add(beacon);
  const relief=group.clone();
  const jade=new T.MeshBasicMaterial({color:0x77fadb,toneMapped:false});
  for(const child of relief.children.slice(1))(child as T.Mesh).material=jade;
  return {group,relief};
}
