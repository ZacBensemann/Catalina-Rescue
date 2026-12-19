import {BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, type Scene} from 'three';

type Zone={x:number,z:number,radius:number,ceiling:number,status:string};

// Unit cylinder in one draw. Vertex alpha keeps the centre of each gate clear
// for spotting aircraft, with short downward chevrons marking the height limit.
function perimeter(){
  const vertices:number[]=[], colors:number[]=[], indices:number[]=[];
  const step=Math.PI*2/144;
  function point(i:number,r:number,y:number,opacity:number){
    vertices.push(Math.sin(i*step)*r,y,Math.cos(i*step)*r);
    colors.push(1,1,1,opacity);
  }
  function quad(){
    const n=vertices.length/3-4;
    indices.push(n,n+1,n+2,n,n+2,n+3);
  }
  for(let i=0;i<144;i++){
    point(i,1,.004,.86); point(i+1,1,.004,.86);
    point(i+1,.987,.004,.86); point(i,.987,.004,.86);
    quad();
    if(i%3===0){
      point(i,1,1,.58); point(i+1.6,1,1,.58);
      point(i+1.6,1,.997,.58); point(i,1,.997,.58);
      quad();
    }
    if(i%12!==0)continue;
    for(const end of [0,1]){
      const mid=.5;
      point(i-.055,1,end,.72); point(i+.055,1,end,.72);
      point(i+.055,1,mid,.12); point(i-.055,1,mid,.12);
      quad();
    }
    for(const side of [-1,1]){
      point(i,1,.966,.9); point(i+side*.72,1,.986,.9);
      point(i+side*.72,1,.994,.9); point(i,1,.974,.9);
      quad();
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,4));
  geometry.setIndex(indices);
  return geometry;
}

export class ControlRing {
  private mesh?:Mesh<BufferGeometry,MeshBasicMaterial>;
  constructor(private scene:Scene){}

  update(zone?:Zone){
    if(!zone){
      if(this.mesh)this.mesh.visible=false;
      return;
    }
    if(!this.mesh){
      const material=new MeshBasicMaterial({
        transparent:true,vertexColors:true,depthWrite:false,side:DoubleSide,toneMapped:false
      });
      material.forceSinglePass=true;
      this.mesh=new Mesh(perimeter(),material);
      this.scene.add(this.mesh);
    }
    this.mesh.visible=true;
    this.mesh.position.set(zone.x,0,zone.z);
    this.mesh.scale.set(zone.radius,zone.ceiling,zone.radius);
    this.mesh.material.color.setHex(zone.status==='red'?0xff5648:zone.status==='blue'?0x39bfff:
      zone.status==='contested'?0xffb32d:0xd9fff4);
  }

  dispose(){
    if(!this.mesh)return;
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh=undefined;
  }
}
