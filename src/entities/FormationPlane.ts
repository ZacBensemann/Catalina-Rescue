import * as T from 'three';

// Bake indexed parts into one opaque mesh. No individual matrix updates for
// fixed parts, and no canvas textures or additional asset requests on join.
class Batch {
  private xyz:number[]=[];
  private normals:number[]=[];
  private colors:number[]=[];
  private indices:number[]=[];

  add(geo:T.BufferGeometry,paint:number,x:number,y:number,z:number){
    const offset=this.xyz.length/3;
    const {position:p,normal:n}=geo.attributes;
    const c=new T.Color(paint);
    for(let i=0;i<p.count;i++){
      this.xyz.push(x+p.getX(i),y+p.getY(i),z+p.getZ(i));
      this.normals.push(n.getX(i),n.getY(i),n.getZ(i));
      this.colors.push(c.r,c.g,c.b);
    }
    const index=geo.getIndex();
    for(let i=0;i<(index?.count??p.count);i++)this.indices.push(offset+(index?index.getX(i):i));
    geo.dispose();
  }

  finish(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(this.normals,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3));
    g.setIndex(this.indices);
    g.computeBoundingSphere();
    return g;
  }
}

const slate=0x476579, silver=0xd4e3e6, blue=0x287dc3, dark=0x192938, glass=0x23465b;
const oval=(x:number,y:number,z:number)=>new T.SphereGeometry(1,10,6).scale(x,y,z);
const profile=(points:[number,number][],segments=12)=>
  new T.LatheGeometry(points.map(([along,r])=>new T.Vector2(r,along)),segments);
const forward=(points:[number,number][])=>profile(points).rotateX(Math.PI/2);

export type Fracture=-1|1|2; // port, starboard, tail
function airframe(breakAt?:Fracture,fragment?:Batch){
  const b=new Batch();
  const hull=forward([[-9.45,0],[-8.8,.76],[-6.1,1.32],[-3,1.5],[1.7,1.49],
    [3.1,1.33],[6.8,.65],[8.8,.36],[9.3,0]]);
  const verts=hull.attributes.position;
  for(let i=0;i<verts.count;i++){
    const y=verts.getY(i), z=verts.getZ(i);
    const step=z>2?.67:1;
    verts.setY(i,(y>0?y*.85:y*step)+Math.max(0,z-2)*.14);
  }
  hull.computeVertexNormals();
  b.add(hull,slate,0,.26,0);
  b.add(oval(1.36,.84,6.5),silver,0,-.49,-2.43);
  b.add(oval(1.25,.91,1.84),glass,0,1.22,-4.65);
  b.add(oval(1.03,.14,1.2),slate,0,2,-4.54);
  b.add(new T.BoxGeometry(.09,.83,.12).rotateX(.48),silver,0,1.63,-6.15);
  b.add(oval(.82,.82,.82),glass,0,.54,-8.82);
  b.add(oval(.71,1.69,1.69),slate,0,2.05,-.9);

  // Parasol wing with an elliptical section and tapered outer panels.
  const wing=(part:Batch,points:[number,number][])=>part.add(profile(points)
    .rotateZ(-Math.PI/2).scale(1,.32,2.18),slate,0,3.34,-1.1);
  const left=breakAt===-1?fragment!:b,right=breakAt===1?fragment!:b;
  wing(left,[[-13.48,0],[-13.14,.64],[-6.75,1],[-6.75,0]]);
  wing(b,[[-6.75,0],[-6.75,1],[6.75,1],[6.75,0]]);
  wing(right,[[6.75,0],[6.75,1],[13.14,.64],[13.48,0]]);
  const tail=breakAt===2?fragment!:b;
  tail.add(profile([[0,.47],[1,1.5],[3,1.3],[4.65,.85],[5,0]]).scale(.18,1,1),slate,0,.79,7.74);
  tail.add(oval(.16,.35,.91),blue,0,5.27,7.74);
  tail.add(oval(4.67,.16,1.26),silver,0,3.38,7.55);

  for(const side of [-1,1]){
    b.add(oval(.64,.97,1.13),glass,side*1.36,.46,2.75);
    b.add(new T.TorusGeometry(.99,.055,4,14).scale(1.12,1,1).rotateY(Math.PI/2),
      silver,side*1.39,.46,2.75);
    for(const z of [-1.9,.12]){
      b.add(new T.CylinderGeometry(.08,.09,4.91,5).rotateZ(-side*1.04),silver,side*3.45,1.88,z);
    }
    const x=side*3.9;
    b.add(forward([[-1,.82],[-.78,.97],[.65,.97],[2.9,.48],[3.8,0]]),slate,x,3.24,-3.15);
    b.add(new T.CylinderGeometry(.94,.94,.19,14).rotateX(Math.PI/2),blue,x,3.24,-4.1);
    b.add(oval(.82,.82,.11),dark,x,3.24,-4.19);
    b.add(oval(.3,.3,.52),silver,x,3.24,-4.33);
    const tip=side<0?left:right;
    tip.add(oval(.55,.48,1.98),silver,side*13.15,3.16,-1.1);
    tip.add(oval(.18,.15,.19),side<0?0xff4231:0x46f299,side*13.48,3.38,-2.25);
    tip.add(oval(.44,.27,1.75),blue,side*11.14,3.34,-1.1);
    tip.add(oval(.13,.28,1.81),silver,side*10.49,3.34,-1.1);
  }
  return b.finish();
}

function rotor(){
  const b=new Batch();
  for(let i=0;i<3;i++){
    const a=i*2*Math.PI/3;
    b.add(oval(.145,.92,.056).rotateZ(a),dark,-Math.sin(a),Math.cos(a),0);
    b.add(oval(.096,.12,.06).rotateZ(a),0xffc044,-1.83*Math.sin(a),1.83*Math.cos(a),0);
  }
  return b.finish();
}

// One set of immutable geometry and paint for all peers, three draws per aircraft.
let body:T.BufferGeometry, blades:T.BufferGeometry;
const paint=new T.MeshStandardMaterial({vertexColors:true,roughness:.61,metalness:.24});

export class FormationPlane {
  leftEngineDamage=0;
  rightEngineDamage=0;
  readonly root=new T.Group();
  private readonly props:T.Mesh[]=[];
  readonly debris?:T.Mesh;
  constructor(breakAt?:Fracture){
    let shape:T.BufferGeometry;
    if(breakAt){
      const fragment=new Batch();
      shape=airframe(breakAt,fragment);
      this.debris=new T.Mesh(fragment.finish(),paint);
      this.debris.position.set(breakAt===2?0:breakAt*10,3.3,breakAt===2?7.7:-1.1);
      const p=this.debris.position;
      this.debris.geometry.translate(-p.x,-p.y,-p.z);
    }else shape=body??=airframe();
    blades??=rotor();
    this.root.add(new T.Mesh(shape,paint));
    for(const side of [-1,1]){
      const prop=new T.Mesh(blades,paint);
      prop.position.set(side*3.9,3.24,-4.41);
      prop.rotation.z=side*.43;
      this.props.push(prop);
      this.root.add(prop);
    }
  }
  disposeFracture(){
    if(!this.debris)return;
    this.root.removeFromParent();
    this.debris.removeFromParent();
    // Only the severed body and panel have private geometry. Keep props and paint shared.
    (this.root.children[0] as T.Mesh).geometry.dispose();
    this.debris.geometry.dispose();
  }
  update(dt:number,throttle:number){
    const step=dt*(7+T.MathUtils.clamp(throttle,0,1)*37);
    for(let i=0;i<2;i++){
      const damage=T.MathUtils.clamp(i?this.rightEngineDamage:this.leftEngineDamage,0,100)*.01;
      const prop=this.props[i];
      prop.rotation.z=(prop.rotation.z+step*(1-damage)+dt*4*damage)%(2*Math.PI);
    }
  }
}
