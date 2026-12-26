import * as T from 'three';

// Both outlets, the streams breaking into droplets and the two impact fans
// use one immutable batch. Only the four endpoints and clock change on taxi.
function jets(){
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geometry.setIndex([0,1,2,0,2,3]);
  const stream=48,spray=24,perSide=stream+spray;
  const seeds=new Float32Array(perSide*2*4);
  for(let i=0;i<perSide*2;i++){
    const k=i%perSide;
    seeds[4*i]=i<perSide?0:1;
    seeds[4*i+1]=k<stream?k/stream:1+(k-stream)/spray;
    seeds[4*i+2]=Math.cos(i*2.39996);
    seeds[4*i+3]=Math.sin(i*2.39996);
  }
  geometry.setAttribute('seed',new T.InstancedBufferAttribute(seeds,4));
  geometry.instanceCount=perSide*2;
  geometry.boundingSphere=new T.Sphere(new T.Vector3(0,-1,1),7);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,fog:true,
    uniforms:{
      ...T.UniformsUtils.clone(T.UniformsLib.fog),
      clock:{value:0},
      outlet:{value:[new T.Vector3(),new T.Vector3()]},
      impact:{value:[new T.Vector3(),new T.Vector3()]}
    },
    vertexShader:`
      #include <fog_pars_vertex>
      attribute vec4 seed;
      uniform vec3 outlet[2],impact[2];
      uniform float clock;
      varying vec2 corner;
      varying float alpha;
      void main(){
        int side=int(seed.x);
        vec3 start=outlet[side],end=impact[side];
        float age=fract(seed.y+clock*1.55+seed.x*.35);
        float arc=age*(1.-age);
        float size;
        vec3 center;
        if(seed.y<1.){
          // Constant lateral velocity, vertical acceleration under gravity.
          center=mix(start,end,age);
          center.y+=2.04*arc;
          center.xz+=age*age*.105*seed.zw;
          size=.065+.045*age+.014*seed.z;
          alpha=.84-.34*age;
        }else{
          center=end;
          center.xz+=seed.zw*(.045+.55*age);
          center.y+=arc*(.91+.64*seed.z);
          size=.075+.14*age;
          alpha=.58*(1.-age);
        }
        corner=position.xy;
        vec4 mvPosition=modelViewMatrix*vec4(center,1.);
        mvPosition.xy+=corner*size;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      varying vec2 corner;
      varying float alpha;
      void main(){
        float r=dot(corner,corner);
        vec3 color=mix(vec3(.39,.76,.92),vec3(1.,1.,1.),.5+.5*corner.y);
        gl_FragColor=vec4(color,alpha*(1.-smoothstep(.04,1.,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Catalina bilge discharge';
  mesh.visible=false;
  return mesh;
}

export class BilgeDischarge {
  private readonly mesh=jets();

  constructor(scene:T.Scene){
    scene.add(this.mesh);
  }

  // The caller gates pumping on hull contact. Keep the outlets on the
  // rolling hull, but land both streams on the local tangent to the swell.
  update(position:T.Vector3,quaternion:T.Quaternion,time:number,pumping:boolean,
         waveHeight=position.y-1.77,waveNormal?:T.Vector3){
    this.mesh.visible=pumping;
    if(!pumping)return;
    this.mesh.position.copy(position);
    const u=this.mesh.material.uniforms;
    u.clock.value=time;
    for(let i=0;i<2;i++){
      const side=i===0?-1:1;
      const start:T.Vector3=u.outlet.value[i],end:T.Vector3=u.impact.value[i];
      // Just aft of the wheel wells and below the squadron insignia.
      start.set(side*1.45,-.38,.65).applyQuaternion(quaternion);
      end.set(side*4.18,-.38,1.06).applyQuaternion(quaternion);
      const slope=waveNormal?(waveNormal.x*end.x+waveNormal.z*end.z)/Math.max(.25,waveNormal.y):0;
      end.y=waveHeight-position.y-slope+.055;
    }
  }

  dispose(){
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
