import * as T from 'three';
import {grainMap} from './AlpineSurface.ts';

// Wind pushes ragged banks along the walls. Camera-facing puffs fade on
// approach, so the weather system still sets the actual visibility floor.
export function createMilfordMist(scene:T.Scene,detailed:boolean){
  const centres=[
    [-8900,470,-10720],[-9620,650,-8750],[-7250,420,-9560],
    [-5270,630,-7930],[-5600,410,-5400],[-3900,840,-4900],
    [-2500,390,-5700],[-2100,560,-2500],[250,710,-2570],
    [1100,455,70],[-510,340,840],[2240,640,2050],
    [-6650,1070,-3850],[-9600,970,-4770],[-2000,1080,-9300],
    [-12900,770,-7800],[-6350,1210,-16300],[4100,1100,-3900]
  ];
  const geometry=new T.InstancedBufferGeometry();
  const quad=new T.PlaneGeometry(1,1);
  geometry.setIndex(quad.index);
  geometry.setAttribute('position',quad.attributes.position);
  geometry.setAttribute('uv',quad.attributes.uv);
  const bank:number[]=[],span:number[]=[];
  const parts=detailed?5:3;
  let seed=29381;
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296-.5);
  for(const [x,y,z] of centres)for(let n=0;n<parts;n++){
    bank.push(x+900*rand(),y+124*rand(),z+660*rand(),rand()*22);
    span.push(1310+850*rand(),193+142*rand());
  }
  geometry.setAttribute('bank',new T.InstancedBufferAttribute(new Float32Array(bank),4));
  geometry.setAttribute('span',new T.InstancedBufferAttribute(new Float32Array(span),2));
  geometry.instanceCount=bank.length/4;
  const texture=grainMap();
  texture.name='Milford · windblown vapour';
  const clock={value:0},wind={value:new T.Vector2()},cover={value:.35},day={value:1};
  const mat=new T.ShaderMaterial({
    uniforms:{clock,wind,cover,day,grain:{value:texture}},
    transparent:true,depthWrite:false,
    vertexShader:`
      attribute vec4 bank;
      attribute vec2 span;
      uniform float clock,cover;
      uniform vec2 wind;
      varying vec2 st;
      varying float weight,offset;
      void main(){
        vec3 p=bank.xyz;
        p.xz+=wind*(28.*sin(bank.w+.014*clock));
        p.y+=12.*sin(bank.w+clock*.025)-195.*cover;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        weight=smoothstep(390.,980.,-mv.z)*(1.-smoothstep(5400.,9600.,-mv.z));
        st=uv;
        offset=bank.w;
        // Roll with the horizon instead of following the aircraft's bank.
        vec2 up=viewMatrix[1].xy;
        vec2 right=vec2(up.y,-up.x);
        mv.xy+=mat2(right,up)*(position.xy*span)*vec2(1.,1.+.9*cover);
        gl_Position=projectionMatrix*mv;
      }
    `,
    fragmentShader:`
      uniform sampler2D grain;
      uniform float clock,day,cover;
      varying vec2 st;
      varying float weight,offset;
      void main(){
        float noise=texture2D(grain,st*vec2(.95,.38)+vec2(offset-.005*clock,.3*offset)).r;
        vec2 d=st*2.-1.;
        float edge=1.-smoothstep(.04,1.,dot(d,d));
        float vapor=smoothstep(.12,.86,noise+.13*edge);
        vec3 tint=mix(vec3(.44,.58,.68),vec3(.92,.95,.98),st.y);
        gl_FragColor=vec4(tint*day,edge*vapor*weight*(.34+.38*cover));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  mat.addEventListener('dispose',()=>texture.dispose());
  const mesh=new T.Mesh(geometry,mat);
  mesh.name='Milford · hanging valley mist';
  mesh.frustumCulled=false;
  scene.add(mesh);
  return (t:number,x:number,z:number,cloud:number,night:boolean)=>{
    wind.value.set(x,z).clampLength(0,9);
    clock.value=t;
    cover.value=T.MathUtils.smoothstep(cloud,.15,.92);
    day.value=night?.043:.92-cover.value*.51;
  };
}
