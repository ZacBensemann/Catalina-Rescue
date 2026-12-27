import * as T from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type WaveAt=(x:number,z:number)=>number;

// Use paired waterline samples at the bow, beam and stern. Averaging over
// the hull filters short chop while keeping the same phase as the sea.
// Both vessel models face local -Z, with starboard along local +X.
export function floatMilfordHull(boat:T.Object3D,waveAt:WaveAt,halfLength:number,halfBeam:number){
  const {x,z}=boat.position,heading=boat.rotation.y;
  const s=Math.sin(heading),c=Math.cos(heading);
  const rx=c*halfBeam,rz=-s*halfBeam,fx=-s*halfLength,fz=-c*halfLength;
  const bowL=waveAt(x+fx-rx,z+fz-rz),bowR=waveAt(x+fx+rx,z+fz+rz);
  const midL=waveAt(x-rx,z-rz),midR=waveAt(x+rx,z+rz);
  const aftL=waveAt(x-fx-rx,z-fz-rz),aftR=waveAt(x-fx+rx,z-fz+rz);
  const port=bowL+2*midL+aftL,starboard=bowR+2*midR+aftR;
  boat.position.y=(port+starboard)/8;
  const pitch=Math.atan2(bowL+bowR-aftL-aftR,4*halfLength);
  const roll=Math.atan2(starboard-port,8*halfBeam);
  boat.rotation.set(pitch,heading,roll,'YXZ');
}

// Independent outbound and inbound lanes, in metres from NZMF. Bake arc
// length once so the boats cruise at a steady speed even around the turns.
function loop(points:number[][]){
  const spline=new T.CatmullRomCurve3(points.map(([x,z])=>new T.Vector3(x,0,z)),true);
  spline.arcLengthDivisions=4096;
  const length=spline.getLength(),samples=spline.getSpacedPoints(1024);
  function at(metres:number,out:T.Vector3){
    const u=T.MathUtils.euclideanModulo(metres,length)*1024/length;
    const i=Math.min(1023,Math.floor(u));
    return out.lerpVectors(samples[i],samples[i+1],u-i);
  }
  return {at,length};
}

export function milfordCruiseRoutes(){
  return [
    loop([[-9590,-10120],[-9760,-11340],[-9460,-12110],[-8850,-11610],
      [-8710,-10030],[-8790,-8650],[-9050,-8500],[-9240,-9190]]),
    loop([[-4340,-6200],[-4500,-6630],[-5020,-6940],[-5860,-7200],
      [-6250,-7190],[-6330,-7080],[-6180,-6990],[-5210,-6810],
      [-4810,-6050],[-4330,-5820]]),
    loop([[-1910,-2960],[-1320,-1860],[-920,-1140],[-896,-1720],
      [-1430,-3300],[-1790,-4250],[-3090,-4690],[-3140,-4230]])
  ];
}

const cream=0xf8f6e8,deck=0x956b49,glass=0x245067,navy=0x172c40,orangeBuoy=0xe97322;

function cruiser(accent:number,detailed:boolean){
  const pieces:T.BufferGeometry[]=[];
  function paint(g:T.BufferGeometry,hex:number){
    const rgb=new Float32Array(g.attributes.position.count*3),c=new T.Color(hex);
    for(let i=0;i<rgb.length;i+=3)c.toArray(rgb,i);
    g.setAttribute('color',new T.BufferAttribute(rgb,3));
    g.deleteAttribute('uv');
    pieces.push(g);
  }
  function box(color:number,x:number,y:number,z:number,w:number,h:number,d:number){
    paint(new T.BoxGeometry(w,h,d).translate(x,y,z),color);
  }
  // The bow points towards local -Z. Curve the foredeck up to the stem.
  function shell(bottom:number,top:number,width:number,color:number){
    const g=new T.BoxGeometry(1,1,34,1,1,detailed?12:7);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const z=p.getZ(i),bow=Math.max(0,(-z-5)/12)**2;
      const y=p.getY(i)>0?top:bottom;
      p.setXYZ(i,p.getX(i)*width*(1-.96*bow)*(1+Math.min(0,y-1)*.084),y+bow*1.23,z);
    }
    g.computeVertexNormals();
    paint(g,color);
  }
  shell(-1.9,1.38,9.6,navy);
  shell(1.38,2.02,9.6,accent);
  shell(2.02,2.9,9.7,cream);
  shell(2.9,3.04,9.3,deck);
  for(let i=0;i<2;i++){
    const h=3.04+i*2.78,w=8.2-i*.9,d=23-i*6;
    box(cream,0,h+.6,1,w,1.2,d);
    box(glass,0,h+1.85,1,w,1.49,d);
    box(cream,0,h+2.68,1,w+.58,.26,d+.82);
    box(accent,0,h+2.43,1,w+.25,.15,d+.28);
    for(const s of [-1,1]){
      for(let j=0;j<=6;j++)box(cream,w*.5*s,h+1.82,1+d*(j/6-.5),.11,1.55,.18);
      box(cream,s*1.48,h+1.82,1-d*.5,.16,1.55,.12);
      if(detailed && !i){
        box(cream,s*4.56,h+1,11, .08,.1,11);
        for(let j=0;j<=5;j++)box(cream,s*4.56,h+.5,6+2*j,.08,1,.08);
      }
    }
  }
  box(accent,0,9.38,6.7,2.14,2.55,2.28);
  box(navy,0,10.67,6.7,2.19,.42,2.36);
  box(cream,0,10.34,-2.4,.28,4.56,.28);
  box(cream,0,11.36,-2.4,3.86,.32,.53);
  for(const s of [-1,1]){
    box(0xff6912,s*2.57,8.91,3,.96,.72,4.3);
    box(cream,s*2.57,9.18,3,1,.28,.63);
    box(cream,s*3,5.04,14.32,.3,4.1,.29);
    box(cream,s*2.24,7,14.31,1.72,.24,.24);
    box(orangeBuoy,s*2.31,5.8,14.31,1.1,1.24,3.29);
  }
  const mesh=new T.Mesh(mergeGeometries(pieces),new T.MeshLambertMaterial({vertexColors:true}));
  for(const g of pieces)g.dispose();
  mesh.name='Milford · sightseeing launch';
  return mesh;
}

// Three turbulent trails and the navigation lights share a single pass.
// Follow the curved track astern instead of rotating an entire wake at turns.
export function createMilfordCruises(scene:T.Scene,detailed:boolean){
  const count=detailed?155:74;
  const fleet=milfordCruiseRoutes().map((route,i)=>{
    const boat=cruiser([0xce3624,0x00878d,0xd99417][i],detailed);
    const size=[1.22,1,.86][i];
    boat.scale.setScalar(size);
    scene.add(boat);
    return {boat,size,route,speed:8.5+i*.83};
  });
  const geo=new T.BufferGeometry();
  const position=new T.BufferAttribute(new Float32Array((count+3)*fleet.length*3),3).setUsage(T.DynamicDrawUsage);
  const radius=new T.BufferAttribute(new Float32Array(position.count),1).setUsage(T.DynamicDrawUsage);
  const side=new Float32Array(count);
  const widths=new Float32Array(count);
  for(let i=0;i<count;i++){
    side[i]=i%3===0?0:(i%2?1:-1)*(.89+.17*Math.sin(i*37));
    widths[i]=1+.3*Math.sin(i*19);
  }
  geo.setAttribute('position',position);geo.setAttribute('size',radius);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    uniforms:{scale:{value:500},night:{value:0}},
    vertexShader:`
      attribute float size;
      uniform float scale,night;
      varying vec4 tint;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        float apparent=scale/max(1.,-p.z);
        if(size>0.){
          gl_PointSize=clamp(7.*size*apparent,1.,84.);
          tint=vec4(.75,.98,1.,(.61-.48*night)*min(1.,size)*smoothstep(.025,.16,apparent));
        }else{
          gl_PointSize=clamp(2.*apparent,7.,58.);
          tint=vec4(size< -2.5?vec3(.1,1.,.37):size< -1.5?vec3(1.,.04,.01):vec3(1.,.92,.62),night);
        }
      }`,
    fragmentShader:`
      varying vec4 tint;
      void main(){
        vec2 d=gl_PointCoord*2.-1.;
        float a=max(0.,1.-dot(d,d));
        gl_FragColor=vec4(tint.rgb,tint.a*a*a);
        #include <colorspace_fragment>
      }`
  });
  const wake=new T.Points(geo,material),buffer=new T.Vector2();
  wake.name='Milford · cruise wakes';
  wake.frustumCulled=false;
  wake.onBeforeRender=(renderer,_,cam)=>{
    material.uniforms.scale.value=.5*renderer.getDrawingBufferSize(buffer).y*cam.projectionMatrix.elements[5];
  };
  scene.add(wake);
  const p=new T.Vector3(),direction=new T.Vector3();
  function update(time:number,night:boolean,waveAt?:WaveAt){
    let k=0;
    material.uniforms.night.value=Number(night);
    for(const {boat,size,route,speed} of fleet){
      const d=time*speed;
      route.at(d,boat.position);
      route.at(d+8,direction).sub(route.at(d-8,p));
      boat.rotation.set(0,Math.atan2(-direction.x,-direction.z),0,'YXZ');
      if(waveAt)floatMilfordHull(boat,waveAt,12*size,4*size);
      boat.updateMatrix();
      for(let i=0;i<count;i++){
        const t=(time*.062+i/count)%1;
        const distance=d-(side[i]?-6:17)*size-146*t;
        route.at(distance,p);
        route.at(distance+4,direction).sub(p).normalize();
        const offset=side[i]*(4.5*size+23*t)+Math.sin(i*9+t*18)*(1+3*t);
        radius.setX(k,widths[i]*(1-t*t*t));
        const x=p.x+direction.z*offset,z=p.z-direction.x*offset;
        position.setXYZ(k++,x,(waveAt?.(x,z)??0)+.34+.16*Math.sin(i+time*3),z);
      }
      for(let j=0;j<3;j++){
        radius.setX(k,-1-j);
        p.set(j===0?0:j===1?-3.7:3.7,j===0?12.7:8.92,j===0?-2.4:-6.7).applyMatrix4(boat.matrix);
        position.setXYZ(k++,p.x,p.y,p.z);
      }
    }
    position.needsUpdate=radius.needsUpdate=true;
  }
  update(0,false);
  return update;
}
