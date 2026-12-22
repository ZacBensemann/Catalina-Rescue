import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// The pilot and his waving arm are already part of the raft. Fill opposite
// sides first, leaving the port survival pack and the centre thwart clear.
const seats=[
  {x:-1.54,z:1.01,yaw:.99,turn:-.65,size:1,skin:0x884e32,suit:0x254c66,vest:0xff6717,hat:'watch'},
  {x:1.43,z:-.99,yaw:-2.09,turn:.74,size:1.05,skin:0xc28359,suit:0x736251,vest:0xffb51b,hat:'cap'},
  {x:1.08,z:1.17,yaw:1.88,turn:-.73,size:.91,skin:0xe6aa7d,suit:0x3c6052,vest:0xff5315,hat:'bun'},
  {x:-.86,z:-1.29,yaw:1.48,turn:.69,size:.97,skin:0xb57249,suit:0x573a3b,vest:0xffbe26,hat:'watch'},
  {x:2.12,z:.05,yaw:-1.43,turn:-.29,size:1,skin:0x754730,suit:0x47515c,vest:0xff7119,hat:'cap'}
];

/** One indexed mesh. Each seat ends on a triangle boundary so changing the
 * party size only changes the draw range, even when the next group grows. */
export function buildEvacPassengers(material:THREE.Mesh['material']){
  const pieces:THREE.BufferGeometry[]=[];
  const ends=[0];
  const shell=new THREE.SphereGeometry(1,6,4);
  const block=new THREE.BoxGeometry();
  const belt=0x243038,boots=0x392c26,tape=0xfff5d3,hair=0x30231f;
  let count=0;
  for(const seat of seats){
    const {skin,suit,vest,size}=seat;
    const pose=new THREE.Matrix4().makeRotationY(seat.yaw)
      .scale(new THREE.Vector3(size,size,size)).setPosition(seat.x,.64,seat.z);
    const head=new THREE.Matrix4().makeRotationY(seat.turn).setPosition(0,1.27,-.055);
    const add=(shape:THREE.BufferGeometry,color:number,face=false)=>{
      if(face)shape.applyMatrix4(head);
      shape.applyMatrix4(pose);
      const tint=new THREE.Color(color);
      const rgb=new Float32Array(shape.attributes.position.count*3);
      for(let i=0;i<rgb.length;i+=3)tint.toArray(rgb,i);
      shape.setAttribute('color',new THREE.BufferAttribute(rgb,3));
      pieces.push(shape);
      count+=shape.index!.count;
    };
    const oval=(x:number,y:number,z:number,w:number,h:number,d:number,color:number,roll=0)=>
      add(shell.clone().scale(w,h,d).rotateZ(roll).translate(x,y,z),color);
    const box=(x:number,y:number,z:number,w:number,h:number,d:number,color:number)=>
      add(block.clone().scale(w,h,d).translate(x,y,z),color);

    // Tucked knees and boot soles on the canvas, shoulders above the tube.
    box(0,.075,.03,.55,.15,.38,0x455846);
    oval(0,.66,0,.36,.53,.27,suit);
    oval(0,.87,-.055,.39,.25,.283,vest);
    box(0,.905,-.321,.31,.063,.028,tape);
    oval(0,1.058,-.046,.136,.143,.13,skin);
    for(const side of [-1,1]){
      const x=side*.164;
      add(shell.clone().scale(.153,.148,.34).rotateX(-.39).translate(x,.256,.214),suit);
      box(x,.25,.505,.228,.364,.21,suit);
      box(x,.091,.575,.237,.182,.357,boots);
      oval(x,.805,.177,.16,.329,.151,vest,side*.1);
      box(x,.923,.318,.136,.073,.036,tape);
      oval(side*.37,.739,.016,.111,.294,.13,suit,-side*.136);
      oval(side*.39,.535,.216,.108,.122,.254,suit,side*.16);
      oval(side*.302,.55,.424,.107,.095,.124,skin);
    }
    box(0,.646,.257,.62,.083,.094,belt);
    box(0,.646,.313,.093,.083,.034,0xb0bcbb);
    // Two travellers hold strapped canvas bundles on their laps.
    if(seat.hat==='watch'){
      box(0,.55,.443,.498,.205,.23,0x999064);
      for(const x of [-.155,.155])box(x,.55,.443,.045,.214,.24,belt);
    }
    add(shell.clone().scale(.213,.25,.211),skin,true);
    add(shell.clone().scale(.235,.192,.222).translate(0,.083,-.042),hair,true);
    for(const side of [-1,1]){
      add(shell.clone().scale(.045,.064,.051).translate(side*.201,.005,.011),skin,true);
      add(block.clone().scale(.044,.026,.024).translate(side*.08,.007,.186),hair,true);
    }
    add(shell.clone().scale(.039,.044,.044).translate(0,-.05,.199),skin,true);
    if(seat.hat==='bun'){
      add(shell.clone().scale(.114,.124,.11).translate(0,.139,-.239),hair,true);
    }else{
      const wool=seat.hat==='watch';
      add(shell.clone().scale(.246,.181,.246).translate(0,.134,0),wool?0x214563:suit,true);
      if(wool)add(new THREE.CylinderGeometry(.242,.238,.078,9).translate(0,.099,0),0x396289,true);
      else add(shell.clone().scale(.218,.032,.17).translate(0,.109,.206),belt,true);
    }
    ends.push(count);
  }
  const mesh=new THREE.Mesh(mergeGeometries(pieces),material);
  mesh.name='Evacuation passengers';
  return {mesh,show(extra:number){
    const count=ends[extra]??0;
    mesh.visible=count>0;
    mesh.geometry.setDrawRange(0,count);
  }};
}
