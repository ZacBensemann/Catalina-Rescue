import * as T from 'three';

const cells=9, divisions=6, span=cells*divisions;
const chord=[0,.038,.11,.2,.31,.42,.53,.64,.74,.83,.91,.97,1];
const stride=chord.length, skin=(span+1)*stride;
const smooth=T.MathUtils.smoothstep;

// Ripstop grid, reinforcing tapes and two swept chevrons. The design runs
// across the sewn cells on both faces and is readable from the harness.
function fabric(){
  const width=cells*96,height=320;
  const data=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const t=y/height,u=Math.abs((x+.5)*2/width-1);
    const d=t-.38*u, seam=Math.min(x%96,95-x%96);
    let rgb=u>7/9?0xff5219:u>5/9?0x063655:u>3/9?0x0588ae:0x005185;
    if(d>.11 && d<.43)rgb=0xffab15;
    if(d>.16 && d<.34)rgb=0xff6017;
    if(d>.44 && d<.62)rgb=0xfff4dc;
    if(d>.64 && d<.72)rgb=0x00b8c6;
    if(t<.036 || t>.957)rgb=0x112c45;
    if(y===12 || y===304 || (seam===3 && y%5<3))rgb=0xffecad;
    const gain=(seam<2?.58:seam<5?.88:1)*(x%8===0 || y%8===0?.932:1)
      *(.985+.014*Math.sin(x*12.5+y*27.2));
    const i=4*(y*width+x);
    data[i]=(rgb>>16)*gain;
    data[i+1]=(rgb>>8&255)*gain;
    data[i+2]=(rgb&255)*gain;
    data[i+3]=255;
  }
  const map=new T.DataTexture(data,width,height);
  map.colorSpace=T.SRGBColorSpace;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

function makeWing(){
  const geo=new T.BufferGeometry();
  const uv:number[]=[],color:number[]=[],indices:number[]=[];
  const sources:number[]=[];
  function vertex(source:number,u:number,t:number,shade:number){
    const id=sources.length;
    sources.push(source);
    uv.push(u,t);
    color.push(shade,shade,shade);
    return id;
  }
  // Connected upper and lower surfaces. Shadow at the ribs emphasises
  // the inflated centre of each bay even on the unlit side.
  for(let face=0;face<2;face++)for(let i=0;i<=span;i++){
    for(let k=0;k<stride;k++){
      const a=vertex(-1,i/span,chord[k],i%divisions===0?.68:1);
      if(!i || !k)continue;
      const b=a-stride;
      if(face)indices.push(b-1,a-1,b,b,a-1,a);
      else indices.push(b-1,b,a-1,b,a,a-1);
    }
  }
  // Rib partitions and a recessed dark baffle inside the open nose.
  // Reuse skin positions, with independent normals at the fabric folds.
  function wall(start:number,step:number,count:number,shade:number){
    for(let k=0;k<count;k++){
      const i=start+k*step;
      const a=vertex(i,.5,.81,shade);
      vertex(i+skin,.5,.81,shade*.62);
      if(k)indices.push(a-2,a-1,a,a,a-1,a+1);
    }
  }
  for(let j=0;j<=cells;j++)wall(j*divisions*stride,1,stride,j===0||j===cells?.8:.29);
  wall(2,stride,span+1,.09);
  const position=new T.BufferAttribute(new Float32Array(sources.length*3),3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',position);
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('color',new T.Float32BufferAttribute(color,3));
  geo.setIndex(indices);
  const map=fabric();
  const material=new T.MeshLambertMaterial({map,vertexColors:true,side:T.DoubleSide,
    emissive:0x444444,emissiveMap:map});
  const mesh=new T.Mesh(geo,material);
  mesh.name='Nine-cell ram-air canopy';
  mesh.frustumCulled=false;
  return {mesh,position,sources,map};
}

// Four-sided cord sections stay visible below the canopy and carry the
// front and rear webbing, steering toggles and line cascades in one draw.
function makeLines(){
  const geo=new T.BufferGeometry();
  const capacity=96;
  const pos=new T.BufferAttribute(new Float32Array(capacity*24),3).setUsage(T.DynamicDrawUsage);
  const paint=new T.BufferAttribute(new Float32Array(capacity*24),3);
  const indices:number[]=[];
  for(let i=0;i<capacity*8;i+=8)for(let j=0;j<4;j++){
    const a=i+j,b=i+(j+1)%4;
    indices.push(a,b,a+4,a+4,b,b+4);
  }
  geo.setAttribute('position',pos);
  geo.setAttribute('color',paint);
  geo.setIndex(indices);
  const mesh=new T.Mesh(geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
  mesh.name='Risers and suspension lines';
  mesh.frustumCulled=false;
  const axis=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3(),color=new T.Color();
  let count=0;
  function line(a:T.Vector3,b:T.Vector3,r:number,tint:number,depth=r){
    axis.subVectors(b,a).normalize();
    if(Math.abs(axis.z)<.95)u.set(axis.y,-axis.x,0);
    else u.set(0,axis.z,-axis.y);
    u.normalize().multiplyScalar(r);
    v.crossVectors(axis,u).normalize().multiplyScalar(depth);
    color.setHex(tint);
    for(let j=0;j<8;j++){
      const p=j<4?a:b,s=j%4<2?1:-1,t=(j+1)%4<2?1:-1;
      pos.setXYZ(count,p.x+s*u.x+t*v.x,p.y+s*u.y+t*v.y,p.z+s*u.z+t*v.z);
      paint.setXYZ(count++,color.r,color.g,color.b);
    }
  }
  function flush(){
    geo.setDrawRange(0,count*3);
    pos.needsUpdate=true;
    count=0;
  }
  return {mesh,line,flush};
}

/** Local origin at the jumper's feet, with the leading edge toward -Z. */
export class JumpWing{
  readonly root=new T.Group();
  private readonly canopy=makeWing();
  private readonly cords=makeLines();
  private readonly shoulder=new T.Vector3();
  private readonly link=new T.Vector3();
  private readonly fork=new T.Vector3();
  private readonly end=new T.Vector3();
  private touchdown?:number;

  constructor(){
    this.root.name='Jump wing';
    this.root.add(this.canopy.mesh,this.cords.mesh);
    this.root.visible=false;
  }

  update(open:number,bank:number,brake:number,time:number,landed:boolean,
    gripLeft?:T.Vector3,gripRight?:T.Vector3){
    if(!landed)this.touchdown=undefined;
    else this.touchdown??=time;
    this.root.visible=open>.005;
    if(!this.root.visible)return;
    const sink=smooth(time-(this.touchdown??time),.06,1.95);
    const lines=smooth(open,0,.48);
    const air=smooth(open,.16,1)*(1-.89*sink);
    const width=.067+.933*smooth(open,.19,.96)*(1-.39*sink);
    const lift=1.85+5.01*lines+.17*Math.sin(Math.PI*open);
    const drift=.11*Math.sin(time*1.7)+.48*bank;
    const {position:p,sources,mesh}=this.canopy;
    for(let i=0;i<=span;i++){
      const u=i*2/span-1,tip=u*u;
      const puff=Math.abs(Math.sin(i*Math.PI/divisions));
      const pull=Math.max(brake,Math.max(0,bank*u));
      const edge=1.22*tip+.34*tip*tip;
      const roll=.68*bank*u;
      const flutter=Math.sin(9*time+13*u);
      for(let k=0;k<stride;k++){
        const t=chord[k],tail=t*t*t*t;
        const x=(4.02*u*(1-.058*t)+.11*u*(1-tip))*width+drift*air;
        const z=(t-.5)*(3.05-.59*tip)*(.18+.82*air)+.26*tip*air
          +.58*(1-lines)+.25*bank*u*air+sink*(3.6+.57*Math.sin(8*u)+t);
        const y=lift+air*(.18*Math.sin(Math.PI*t)-edge-roll
          -tail*(.17+.64*pull+.038*flutter)+.042*Math.sin(time*2+u*3));
        const fold=.16*Math.sin(i*1.7+t*8+time*2)*(1-air);
        const axis=T.MathUtils.lerp(y,.19+.12*puff+.072*Math.sin(18*u+t*9),sink)+fold;
        const depth=(.142+.29*Math.sqrt(t))*(1-t*t)*(.13+.87*air)+.005;
        const id=i*stride+k;
        p.setXYZ(id,x,Math.max(.04,axis+depth*(1+.52*puff)),z);
        p.setXYZ(id+skin,x,Math.max(.025,axis-depth*(.62+.32*puff)),z+.053*(1-t)**6);
      }
    }
    for(let i=skin*2;i<sources.length;i++)p.copyAt(i,p,sources[i]);
    p.needsUpdate=true;
    mesh.geometry.computeVertexNormals();
    this.suspend(open,bank,brake,lines,sink,landed,gripLeft,gripRight);
  }

  private suspend(open:number,bank:number,brake:number,lines:number,sink:number,landed:boolean,
    gripLeft?:T.Vector3,gripRight?:T.Vector3){
    const {line,flush}=this.cords;
    const {shoulder,link,fork,end}=this;
    const p=this.canopy.position;
    // Track the torso pitch in JumpBody while the jumper swings upright.
    const pitch=landed?-.23:-1.48*(1-open)+.13*Math.sin(Math.PI*open);
    const hip=landed?.13+.87*Math.cos(.46):1;
    for(const side of [-1,1]){
      const pull=Math.max(brake,Math.max(0,bank*side));
      shoulder.set(.21*side,hip+.47*Math.cos(pitch),.47*Math.sin(pitch));
      for(let row=0;row<3;row++){
        const fore=row===0;
        link.set(.34*side,1.61+lines*.62-.71*sink,(fore?-.14:.11)+sink*.26);
        if(row!==2){
          line(shoulder,link,.022,0x152733,.006);
          end.lerpVectors(shoulder,link,.9);
          line(end,link,.026,0x899496,.01);
        }
        const k=2+3*row;
        for(let group=0;group<2;group++){
          const first=group===0?0:2,last=group===0?2:5;
          const center=side<0?(first+last-1)*.5:cells-(first+last-1)*.5;
          fork.fromBufferAttribute(p,skin+center*divisions*stride+k).lerp(link,.49);
          fork.y=Math.max(.045,fork.y-sink*.94);
          line(link,fork,.006,fore?0x485363:0xe8dcc0);
          for(let j=first;j<last;j++){
            end.fromBufferAttribute(p,skin+(side<0?j:cells-j)*divisions*stride+k);
            line(fork,end,.0042,fore?0x5f6a75:0xf5eacc);
          }
        }
      }
      // Pulling one toggle cups its half of the trailing edge.
      const hand=side<0?gripLeft:gripRight;
      if(hand)link.copy(hand);
      else link.set(side*.46,1.92-.4*pull-.55*sink,-.185+sink*.33);
      link.x-=.087*side;
      end.copy(link); end.x+=.174*side;
      line(link,end,.016,0xffb51d);
      fork.copy(link); fork.x+=.087*side; fork.y+=.122;
      line(link,fork,.008,0xf48311);
      line(end,fork,.008,0xf48311);
      link.fromBufferAttribute(p,skin+(side<0?1:8)*divisions*stride+stride-1).lerp(fork,.36);
      link.y=Math.max(.05,link.y-.8*sink);
      line(fork,link,.006,0xe28827);
      for(let j=0;j<4;j++){
        end.fromBufferAttribute(p,skin+(side<0?j:cells-j)*divisions*stride+stride-1);
        line(link,end,.004,0xf8be65);
      }
    }
    flush();
  }

  dispose(){
    this.root.removeFromParent();
    this.canopy.map.dispose();
    for(const {mesh} of [this.canopy,this.cords]){
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
