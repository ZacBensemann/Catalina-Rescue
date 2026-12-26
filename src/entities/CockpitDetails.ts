import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute,
  Group, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3,
} from 'three';

import { trainerCabin } from './TrainerCabin.ts';
import { spitfireCabin } from './SpitfireCabin.ts';

type Point=[number,number,number];
const cabins={
  cessna:  {frame:0xb19272, piping:0xe5c89b, pad:0x543525},
  spitfire:{frame:0x658774, piping:0xb9b89b, pad:0x513024},
  corsair: {frame:0x425e60, piping:0x95a8a6, pad:0x242528},
  mustang: {frame:0x69724b, piping:0xb8b78e, pad:0x332920},
  zero:    {frame:0x397568, piping:0xadbc9e, pad:0x562f21},
};

// One indexed draw for all static fittings. Coordinates are in aircraft metres.
// Leave both the reflector cone and the five live instrument faces untouched.
export function addCockpitDetails(group:Group, model:keyof typeof cabins){
  const {frame,piping,pad}=cabins[model];
  const iron=0x273033, black=0x10161a, nickel=0xa6aba7, brass=0xc39650, red=0xb03724;
  const trainer=model==='cessna', z=trainer?-.92:.46, rail=trainer?.793:.72+.88/6;
  const edge=trainer?.51:.44, floor=trainer?.424:.484;
  const positions:number[]=[], normals:number[]=[], colors:number[]=[], indices:number[]=[];
  const unitBox=new BoxGeometry(), unitRod=new CylinderGeometry(1,1,1,8);
  const matrix=new Matrix4(), rot=new Quaternion(), up=new Vector3(0,1,0);
  const p=new Vector3(), size=new Vector3(), a=new Vector3(), b=new Vector3();
  const color=new Color();
  function stamp(geometry:BufferGeometry,tint:number){
    const offset=positions.length/3;
    color.setHex(tint);
    const {position,normal}=geometry.attributes;
    for(let i=0;i<position.count;i++){
      p.fromBufferAttribute(position,i).applyMatrix4(matrix);
      positions.push(p.x,p.y,p.z);
      // Cylinder sides and caps, like the box faces, have axis-aligned
      // scaling in the normal plane. Only the rotation changes their direction.
      p.fromBufferAttribute(normal,i).applyQuaternion(rot);
      normals.push(p.x,p.y,p.z);
      colors.push(color.r,color.g,color.b);
    }
    const idx=geometry.index!;
    for(let i=0;i<idx.count;i++)indices.push(offset+idx.getX(i));
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,tint:number){
    rot.identity();
    matrix.compose(a.set(x,y,z),rot,size.set(w,h,d));
    stamp(unitBox,tint);
  }
  function rod(from:Point,to:Point,r:number,tint:number){
    a.set(...from);
    b.set(...to).sub(a);
    size.set(r,b.length(),r);
    a.addScaledVector(b,.5);
    rot.setFromUnitVectors(up,b.normalize());
    matrix.compose(a,rot,size);
    stamp(unitRod,tint);
  }

  // Leather glare roll with folded ends, piping, compression bands and seams.
  const y=rail+.017, front=z+.052;
  const half=edge-.018;
  rod([-half,y,front],[half,y,front],.016,pad);
  rod([-half,y+.011,front+.011],[half,y+.011,front+.011],.0015,piping);
  for(const s of [-1,1]){
    for(const u of [.48,.92]){
      const x=s*half*u;
      rod([x-.006,y,front],[x+.006,y,front],.017,iron);
      rod([x-.003,y,front],[x+.003,y,front],.0175,frame);
    }

    // Visible lower sidewalls continue into the footwell. Cable saddles
    // clamp a pair of control runs to each sill, clear of the pedals.
    const side=s*(edge-.068);
    box(side,floor+.06,z+.289,.012,.12,.46,frame);
    for(const h of [.031,.049]){
      rod([side-s*.009,floor+h,z+.07],[side-s*.009,floor+h,z+.51],.005,h===.031?black:brass);
    }
    for(const dz of [.09,.27,.47]){
      box(side-s*.012,floor+.04,z+dz,.012,.047,.013,nickel);
      box(side-s*.019,floor+.04,z+dz,.003,.009,.007,iron);
    }
    // Recessed rails and latch pawls just beneath the side window.
    const sill=s*(edge-.031);
    const height=trainer?.554:.66;
    box(sill,height,z+.406,.039,.017,.67,frame);
    box(sill,height+.009,z+.406,.017,.003,.63,black);
    box(sill+s*.014,height+.011,z+.406,.003,.004,.64,nickel);
    box(sill,height+.017,z+.425,.042,.022,.056,iron);
    rod([sill,height+.017,z+.42],[sill-s*.06,height+.037,z+.46],.006,nickel);
    rod([sill-s*.06,height+.037,z+.46],[sill-s*.06,height+.037,z+.526],.011,s===-1?red:black);
  }

  if(trainer){
    // Adjustable eyeball vents under the visor pivots, with split vanes.
    for(const s of [-1,1]){
      const x=s*.426;
      box(x,1.188,-.574,.083,.075,.037,frame);
      rod([x,1.184,-.565],[x,1.184,-.546],.032,nickel);
      rod([x,1.184,-.546],[x,1.184,-.542],.027,black);
      for(const dy of [-.011,0,.011])box(x,1.184+dy,-.54,.045,.003,.004,piping);
    }
    // Flap lever and a gated detent plate to the right of the mixture.
    box(.147,.487,z+.013,.051,.059,.021,iron);
    box(.147,.487,z+.024,.008,.048,.003,black);
    for(let j=0;j<4;j++)box(.162,.47+j*.012,z+.024,.011,.002,.003,piping);
    rod([.147,.503,z+.025],[.147,.512,z+.073],.004,nickel);
    box(.147,.512,z+.073,.031,.012,.025,0xe4e2d1);
  }else{
    // Riveted armour feet attach the windscreen to the top of the panel.
    const mount=model==='zero'?.236:model==='corsair'?.329:.277;
    for(const sign of [-1,1]){
      const x=sign*mount;
      box(x,rail+.044,z+.011,.066,.012,.07,iron);
      box(x,rail+.053,z+.011,.044,.012,.032,frame);
      for(const dx of [-.024,.024])rod([x+dx,rail+.05,z+.028],[x+dx,rail+.055,z+.028],.005,nickel);
    }
    // The right-hand equipment shelf varies by airframe. Each box has a
    // raised rim, recessed deck, shielded cable entry and captive fasteners.
    const x=.365, y=.659, mid=z+.225;
    box(x,y-.03,mid,.101,.071,.247,frame);
    box(x,y+.008,mid,.089,.009,.237,iron);
    box(x,y+.013,mid,.079,.003,.211,black);
    for(const dz of [-.098,.098])for(const dx of [-.033,.033])
      rod([x+dx,y+.014,mid+dz],[x+dx,y+.018,mid+dz],.004,nickel);
    rod([x,y-.023,mid-.12],[x,y-.023,z+.023],.009,black);
    if(model==='spitfire'){
      // Serrated trim handwheel and its brass spindle.
      rod([x-.04,y+.02,mid],[x+.04,y+.02,mid],.008,brass);
      rod([x-.009,y+.02,mid],[x+.009,y+.02,mid],.061,frame);
      for(let j=0;j<16;j++){
        const v=y+.02+.061*Math.cos(j*Math.PI/8), u=mid+.061*Math.sin(j*Math.PI/8);
        rod([x-.011,v,u],[x+.011,v,u],.005,iron);
      }
    }else if(model==='zero'){
      // Twin rotary fuel selectors with radial stops.
      for(const dz of [-.05,.05]){
        rod([x,y+.015,mid+dz],[x,y+.026,mid+dz],.029,brass);
        rod([x,y+.026,mid+dz],[x,y+.029,mid+dz],.025,iron);
        box(x,y+.037,mid+dz,.011,.016,.044,piping);
        box(x,y+.046,mid+dz-.015,.009,.003,.006,red);
      }
    }else{
      // Three cowl-flap levers in the radial fighter, two coolant controls
      // in the Mustang. Staggered handles sit in separate machined tracks.
      const n=model==='corsair'?3:2;
      for(let j=0;j<n;j++){
        const px=x+(j-(n-1)/2)*.024;
        box(px,y+.017,mid,.016,.006,.159,nickel);
        box(px,y+.021,mid,.009,.003,.143,black);
        rod([px,y+.021,mid],[px,y+.075,mid+j*.025-.03],.004,frame);
        box(px,y+.076,mid+j*.025-.03,.018,.017,.033,j===0?red:piping);
      }
    }
  }
  if(trainer)trainerCabin({box,rod});
  else if(model==='spitfire')spitfireCabin({box,rod});
  unitBox.dispose();
  unitRod.dispose();
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('normal',new Float32BufferAttribute(normals,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  const mesh=new Mesh(geometry,new MeshStandardMaterial({vertexColors:true,metalness:.26,roughness:.57}));
  mesh.name='Cabin fittings';
  mesh.receiveShadow=true;
  group.add(mesh);
}
