import * as T from 'three';

// Bake indexed parts into one opaque mesh. No individual matrix updates for
// fixed parts, and no canvas textures or additional asset requests on join.
class Batch {
  private xyz:number[]=[];
  private normals:number[]=[];
  private colors:number[]=[];
  private indices:number[]=[];

  add(geo:T.BufferGeometry,paint:number,x:number,y:number,z:number,
      shade?:(color:T.Color,x:number,y:number,z:number)=>void){
    const offset=this.xyz.length/3;
    const {position:p,normal:n}=geo.attributes;
    const base=new T.Color(paint),c=new T.Color();
    for(let i=0;i<p.count;i++){
      const px=x+p.getX(i),py=y+p.getY(i),pz=z+p.getZ(i);
      this.xyz.push(px,py,pz);
      this.normals.push(n.getX(i),n.getY(i),n.getZ(i));
      c.copy(base);
      if(paint===glass)c.lerp(sky,Math.max(0,n.getY(i))*.75);
      shade?.(c,px,py,pz);
      this.colors.push(c.r,c.g,c.b);
    }
    const index=geo.getIndex();
    for(let i=0;i<(index?.count??p.count);i++)this.indices.push(offset+(index?index.getX(i):i));
    geo.dispose();
  }

  // A single tessellated marking avoids layering coplanar decals. The ten
  // sides of the navy disc leave a vertical edge for each white bar.
  roundel(x:number){
    const white=new T.Color(0xedf2f7),navy=new T.Color(0x152c4e);
    const vertex=(u:number,v:number,c:T.Color)=>{
      const px=x+.77*u;
      // Match the two facets flanking the wing crown, just above the skin.
      this.xyz.push(px,3.365+.32*taper(Math.abs(px))-.03*Math.abs(v),-1.1-.77*v);
      this.normals.push(0,1,0);
      this.colors.push(c.r,c.g,c.b);
      return this.xyz.length/3-1;
    };
    const center=vertex(0,0,white);
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5,u=-Math.sin(a),v=Math.cos(a),r=i%2?.33:.85;
      vertex(u*r,v*r,white);
      vertex(u*r,v*r,navy);
      vertex(u,v,navy);
    }
    for(let i=0;i<10;i++){
      const a=center+1+i*3,b=center+1+((i+1)%10)*3;
      this.indices.push(center,a,b, a+1,a+2,b+2, a+1,b+2,b+1);
    }
    const rim=Math.sin(2*Math.PI/5);
    for(const side of [-1,1]){
      const lo=side<0?-1.88:rim,hi=side<0?-rim:1.88;
      const a=vertex(lo,-.26,white),b=vertex(hi,-.26,white);
      const c=vertex(hi,.26,white),d=vertex(lo,.26,white);
      this.indices.push(a,b,c,a,c,d);
    }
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

const slate=0x476579, silver=0xd4e3e6, amber=0xe8a838, dark=0x192938, glass=0x142d40;
const sky=new T.Color(0x80b9cd),edge=new T.Color(0xc7dce5);
const taper=(span:number)=>1-.36*(span-6.75)/(13.14-6.75);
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
  // Static occlusion under the parasol wing and at the base of its pylon.
  b.add(hull,slate,0,.26,0,(c,x,y,z)=>{
    if(z>=-3 && z<=1.7)c.multiplyScalar(.86-.32*Math.max(0,y-.25));
    if(y<-.35)c.lerp(edge,.55);
  });
  b.add(oval(1.36,.84,6.5),silver,0,-.49,-2.43);
  b.add(oval(1.25,.91,1.84),glass,0,1.22,-4.65);
  b.add(oval(1.03,.14,1.2),slate,0,2,-4.54);
  b.add(new T.BoxGeometry(.09,.83,.12).rotateX(.48),silver,0,1.63,-6.15);
  b.add(oval(.82,.82,.82),glass,0,.54,-8.82);
  b.add(oval(.71,1.69,1.69),slate,0,2.05,-.9,(c,x,y)=>{
    c.multiplyScalar(.57+.38*Math.max(0,1-Math.abs(y-2.15)));
  });

  // Parasol wing with an elliptical section and tapered outer panels.
  const wing=(part:Batch,points:[number,number][],color=slate)=>part.add(profile(points)
    .rotateZ(-Math.PI/2).scale(1,.32,2.18),color,0,3.34,-1.1,(c,x,y,z)=>{
      if(z<-2.4)c.lerp(edge,.24);
      if(y<3.3)c.multiplyScalar(.8);
      if(Math.abs(Math.abs(x)-3.9)<.1 || (Math.abs(x)<.1 && y<3.3))c.multiplyScalar(.42);
    });
  const left=breakAt===-1?fragment!:b,right=breakAt===1?fragment!:b;
  wing(b,[[-6.75,0],[-6.75,1],[-3.9,1],[0,1],[3.9,1],[6.75,1],[6.75,0]]);
  const tail=breakAt===2?fragment!:b;
  tail.add(profile([[0,.47],[1,1.5],[3,1.3],[4.65,.85],[5,0]]).scale(.18,1,1),slate,0,.79,7.74);
  tail.add(oval(.16,.35,.91),amber,0,5.27,7.74);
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
    b.add(new T.CylinderGeometry(.94,.94,.31,14).rotateX(Math.PI/2),amber,x,3.24,-4.05);
    b.add(oval(.82,.82,.11),dark,x,3.24,-4.19);
    b.add(oval(.3,.3,.52),silver,x,3.24,-4.33);
    const tip=side<0?left:right;
    // Follow the taper exactly so the recognition band wraps both surfaces
    // and stays attached to the correct panel during a breakup.
    const panel=(points:[number,number][],color=slate)=>{
      if(side<0){
        points.reverse();
        for(const p of points)p[0]*=-1;
      }
      wing(tip,points,color);
    };
    panel([[6.75,0],[6.75,1],[11.9,taper(11.9)]]);
    panel([[11.9,taper(11.9)],[12.55,taper(12.55)]],amber);
    panel([[12.55,taper(12.55)],[13.14,.64],[13.48,0]]);
    tip.roundel(side*9.25);
    tip.add(oval(.55,.48,1.98),silver,side*13.15,3.16,-1.1);
    tip.add(oval(.18,.15,.19),side<0?0xff4231:0x46f299,side*13.48,3.38,-2.25);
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
