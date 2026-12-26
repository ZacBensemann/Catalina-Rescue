import * as T from 'three';

// One draw per active distress signal. Wind moves smoke in world space,
// independent of the heading or rocking of the raft beneath it.
export function rescueFlare(){
  const count=48, phase=new Float32Array((count+1)*3);
  for(let i=0;i<count;i++)phase[i*3]=i/count;
  phase[count*3]=-1;
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(phase,3));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{time:{value:0},wind:{value:new T.Vector2()},scale:{value:500}},
    vertexShader:`
      uniform float time,scale;
      uniform vec2 wind;
      varying float age;
      void main(){
        bool spark=position.x<0.;
        float a=spark ? 0. : fract(position.x+time*.135);
        vec4 p=modelMatrix*vec4(.42,.78,-.05,1.);
        p.y+=a*55.;
        p.xz+=wind*(a*3.)+vec2(sin(21.*a-time),cos(35.*a+time))*(a*3.);
        vec4 view=viewMatrix*p;
        gl_Position=projectionMatrix*view;
        float size=spark ? .64+.07*sin(time*22.) : 1.45+a*16.;
        gl_PointSize=clamp(size*scale/max(.2,-view.z),spark?5.:2.,144.);
        age=spark ? -1. : a;
      }`,
    fragmentShader:`
      varying float age;
      void main(){
        vec2 d=gl_PointCoord*2.-1.;
        float r=dot(d,d);
        float falloff=max(0.,1.-r);
        if(age<0.){
          gl_FragColor=vec4(mix(vec3(1.,.04,.001),vec3(1.,1.,.57),1.-smoothstep(.0,.23,r)),falloff*falloff);
        }else{
          gl_FragColor=vec4(1.,.035+.12*age,.006,.62*falloff*falloff*(1.-age));
        }
        #include <colorspace_fragment>
      }`
  });
  const plume=new T.Points(geometry,material),size=new T.Vector2();
  plume.name='Distress flare';
  plume.frustumCulled=false;
  plume.onBeforeRender=(renderer,_scene,camera)=>{
    material.uniforms.scale.value=.5*renderer.getDrawingBufferSize(size).y*camera.projectionMatrix.elements[5];
  };
  return plume;
}
