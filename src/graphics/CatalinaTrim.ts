import * as T from 'three';

const deck=0x37362f, olive=0x515847, edge=0x81836a, steel=0xa5a696;
const shadow=0x161e20, black=0x252926, brass=0xbf945b, cream=0xebe0b8, red=0xb6432b;

// All fixed hardware shares the deck draw. Stamp unit shapes into a single
// indexed buffer in aircraft coordinates rather than creating a mesh per part.
export function createCatalinaDeck(){
  const unit=new T.BoxGeometry(), pin=new T.CylinderGeometry(1,1,1,8);
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  const point=new T.Vector3(),paint=new T.Color();
  function stamp(shape:T.BufferGeometry,color:number,x:number,y:number,z:number,
    w:number,h:number,d:number,axis:'z'|'x'|'y'='y'){
    const vertices=shape.getAttribute('position'),index=shape.getIndex()!;
    const base=positions.length/3;
    paint.setHex(color);
    for(let i=0;i<vertices.count;i++){
      point.fromBufferAttribute(vertices,i);
      const u=point.x*w,v=point.y*h,t=point.z*d;
      if(axis==='z')positions.push(x+u,y-t,z+v);
      else if(axis==='x')positions.push(x+v,y-u,z+t);
      else positions.push(x+u,y+v,z+t);
      colors.push(paint.r,paint.g,paint.b);
    }
    for(let i=0;i<index.count;i++)indices.push(base+index.getX(i));
  }
  function box(color:number,x:number,y:number,z:number,w:number,h:number,d:number){
    stamp(unit,color,x,y,z,w,h,d);
  }
  function stud(color:number,x:number,y:number,z:number,r:number,depth:number){
    stamp(pin,color,x,y,z,r,depth,r,'z');
  }
  box(deck,0,.58,-4.85,2.65,.14,2.7);
  for(const side of [-1,1]){
    // Channel ribs below the window sills with a returned lip and a
    // continuous low rail. Stop at the dashboard and above the deck.
    box(olive,side*1.128,.735,-4.34,.045,.104,1.61);
    box(edge,side*1.102,.783,-4.34,.012,.014,1.61);
    for(let i=0;i<4;i++){
      const z=-5.02+i*.44;
      box(olive,side*1.12,1.078,z,.062,.578,.063);
      box(edge,side*1.088,1.078,z,.009,.578,.086);
      box(olive,side*1.081,1.078,z,.006,.572,.064);
      for(const y of [.842,1.31])stamp(pin,steel,side*1.075,y,z,.011,.01,.011,'x');
    }
    // Sliding-window latch. The red release grip stays just below the sill.
    const latch=side*1.073;
    box(shadow,side*1.11,1.292,-4.81,.082,.146,.232);
    box(olive,latch,1.292,-4.81,.018,.134,.222);
    stamp(pin,steel,side*1.051,1.295,-4.873,.038,.035,.038,'x');
    box(steel,side*1.026,1.295,-4.78,.025,.023,.203);
    box(red,side*1.025,1.295,-4.70,.035,.038,.087);
    stamp(pin,brass,side*1.008,1.295,-4.873,.017,.016,.017,'x');

    // Fuse trays sit outside the live instrument plane and behind the full
    // travel of the port control column. The port bank has fewer fuses
    // and sits lower to keep the top edge clear of the yoke.
    const port=side<0;
    const x=port ? -.902 : .867, y=port ? .971 : 1.058;
    const rows=port ? 2 : 3, height=rows*.092+.106;
    box(shadow,x,y,-5.151,.291,height+.018,.08);
    box(olive,x,y,-5.107,.276,height,.018);
    box(black,x,y,-5.096,.238,height-.044,.012);
    for(const dx of [-.122,.122])for(const dy of [-1,1]){
      stud(steel,x+dx,y+dy*(height/2-.015),-5.094,.008,.012);
    }
    for(let row=0;row<rows;row++){
      const cy=y+height/2-.116-row*.092;
      for(let column=-1;column<=1;column++){
        const cx=x+.076*column;
        const accent=column===1 && row===0 ? red : cream;
        box(accent,cx,cy+.041,-5.088,.043,.009,.006);
        stud(brass,cx,cy,-5.082,.031,.018);
        stud(shadow,cx,cy,-5.063,.025,.03);
        box(steel,cx,cy,-5.047,.026,.005,.004);
      }
    }
    // Raised slot vents in the two narrow spaces beneath the curved hood.
    const ventY=port ? 1.212 : 1.313;
    const ventX=port ? -.889 : .824;
    box(shadow,ventX,ventY,-5.141,.226,.104,.059);
    for(let j=-1;j<=1;j++)box(edge,ventX,ventY+j*.028,-5.104,.204,.011,.022);
  }
  unit.dispose();
  pin.dispose();
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({
    vertexColors:true,emissive:0x19150e,roughness:.72,metalness:.32
  }));
  mesh.name='Catalina deck and cabin fittings';
  return mesh;
}
