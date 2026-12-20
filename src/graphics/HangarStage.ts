import * as THREE from 'three';
import type {HangarModel} from './HangarModel.ts';

// Main tyre X and Z, nose/tail tyre Z and main tyre radius, in metres.
const wheels={
  catalina:[2.56,.32,-6.4,.75],mitchell:[3.45,.28,-5.55,.465],
  cessna:[1.22,.62,-1.89,.29],spitfire:[.95,-.92,4.28,.33],
  corsair:[2.04,-1.16,4.96,.325],mustang:[1.73,-.92,4.41,.305],zero:[1.73,-.92,4.41,.305]
};

// A small linear HDR panorama. Broad overhead strips and a narrow side bank
// give the curved glass and metal a readable outline at any orbit angle.
function softboxes(renderer:THREE.WebGLRenderer){
  const pixels=new Uint16Array(256*128*4);
  function panel(x:number,y:number,w:number,h:number,r:number,g:number,b:number){
    const rgba=[r,g,b,1].map(v=>THREE.DataUtils.toHalfFloat(v));
    for(let j=y;j<y+h;j++)for(let i=x;i<x+w;i++)pixels.set(rgba,4*(256*j+i));
  }
  panel(0,0,256,64,.055,.081,.12);
  panel(0,64,256,64,.14,.205,.32);
  panel(0,113,256,15,.44,.55,.69);
  for(const u of [12,78,140,206]){
    panel(u,91,37,9,3.8,4.25,4.9);
    panel(u,102,37,4,2.4,2.7,3);
  }
  panel(18,70,16,18,3.7,3.46,3.2);
  panel(156,69,6,20,4.2,5.6,7);
  const texture=new THREE.DataTexture(pixels,256,128,THREE.RGBAFormat,THREE.HalfFloatType);
  texture.mapping=THREE.EquirectangularReflectionMapping;
  texture.colorSpace=THREE.LinearSRGBColorSpace;
  texture.needsUpdate=true;
  const generator=new THREE.PMREMGenerator(renderer);
  try{return generator.fromEquirectangular(texture);}
  finally{generator.dispose();texture.dispose();}
}

// Project an infinite floor behind the model. No near-plane intersections
// during inspection, shadow-map passes, or extra meshes for the painted lines.
function backdrop(){
  const material=new THREE.ShaderMaterial({
    name:'Hangar floor',depthWrite:false,toneMapped:false,
    uniforms:{
      radius:{value:6},gear:{value:new THREE.Vector4()},cockpit:{value:false}
    },
    vertexShader:/* glsl */ `
      varying vec3 ray;
      varying vec2 screen;
      void main(){
        screen=position.xy;
        vec2 slope=(position.xy+projectionMatrix[2].xy)/vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
        ray=vec3(slope,-1.)*mat3(viewMatrix);
        gl_Position=vec4(position.xy,1.,1.);
      }
    `,
    fragmentShader:/* glsl */ `
      varying vec3 ray;
      varying vec2 screen;
      uniform float radius;
      uniform vec4 gear;
      uniform bool cockpit;
      float ellipse(vec2 p){return 1.-smoothstep(0.,1.,dot(p,p));}
      float stripe(float d,float width,float aa){
        return 1.-smoothstep(width-aa,width+aa,abs(d));
      }
      void main(){
        vec3 dir=normalize(ray);
        vec3 base=vec3(.003,.009,.021);
        float glow=1.-smoothstep(.0,.68,abs(dir.y+.03));
        float bay=abs(fract(atan(dir.z,dir.x)*5.092958)-.5);
        float panel=smoothstep(.013,.034,bay);
        vec3 col=base+vec3(.011,.033,.060)*glow*(.78+.22*panel);
        col+=vec3(.025,.043,.054)*smoothstep(.06,.12,bay)*stripe(dir.y-.135,.005,.009);

        vec2 world=cameraPosition.xz+dir.xz*cameraPosition.y/max(.02,-dir.y);
        vec2 p=world/radius;
        float r=length(p);
        float aa=clamp(length(fwidth(p))*.36,.0005,.018);
        float wash=1.-smoothstep(.24,2.7,r);
        vec3 deck=base+vec3(.023,.042,.063)*wash;
        vec2 joint=abs(fract(p*2.+.5)-.5);
        deck*=1.-.20*stripe(min(joint.x,joint.y),.002,aa*2.);
        if(!cockpit){
          // Stop bars, broken wing clearance arc and runway centre guide.
          float arc=stripe(r-1.09,.004,aa)*smoothstep(.11,.15,min(abs(p.x),abs(p.y)));
          float stop=stripe(abs(p.y)-1.09,.008,aa)*(1.-smoothstep(.21,.22,abs(p.x)));
          float guide=stripe(p.x,.005,aa)*smoothstep(.8,.93,abs(p.y))
            *smoothstep(.18,.22,abs(fract(p.y*3.)-.5));
          deck=mix(deck,vec3(.39,.225,.058),.72*max(arc,max(guide,stop))*wash);
          float hull=ellipse((p-vec2(.025,.07))/vec2(.29,1.05));
          float wing=ellipse((p-vec2(.04,-.02))/vec2(1.12,.32));
          vec2 mainGear=(vec2(abs(world.x),world.y)-gear.xy)/gear.w;
          vec2 endGear=(world-vec2(0.,gear.z))/gear.w;
          float contact=max(ellipse(mainGear/vec2(1.24,1.85)),ellipse(endGear/vec2(.87,1.14)));
          deck*=(1.-.69*hull)*(1.-.54*wing)*(1.-.94*contact);
        }
        col=mix(col,deck,(1.-smoothstep(2.,3.6,r))*smoothstep(.02,.07,-dir.y));
        col*=1.-.48*smoothstep(.28,1.82,dot(screen,screen));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }
    `
  });
  const mesh=new THREE.Mesh(new THREE.PlaneGeometry(2,2),material);
  mesh.frustumCulled=false;
  mesh.renderOrder=-1000;
  return mesh;
}

export class HangarStage {
  private readonly background=backdrop();
  private readonly key=new THREE.DirectionalLight(0xffefd7,2.45);
  private readonly rim=new THREE.DirectionalLight(0x9ccfff,3.2);
  private readonly fill=new THREE.HemisphereLight(0xd9edff,0x94adc4,.84);
  private readonly environment:THREE.WebGLRenderTarget;
  private readonly scene:THREE.Scene;

  constructor(renderer:THREE.WebGLRenderer,scene:THREE.Scene){
    this.scene=scene;
    this.environment=softboxes(renderer);
    scene.environment=this.environment.texture;
    this.key.position.set(-.45,.7,-.4);
    this.rim.position.set(.6,.32,.82);
    scene.add(this.background,this.key,this.rim,this.fill);
  }

  frame(model:HangarModel){
    const uniforms=this.background.material.uniforms;
    uniforms.radius.value=model.subjectRadius;
    uniforms.gear.value.fromArray(wheels[model.model]);
  }

  setCockpit(on:boolean){
    this.background.material.uniforms.cockpit.value=on;
    this.fill.intensity=on?1.18:.84;
  }

  dispose(){
    this.scene.remove(this.background,this.key,this.rim,this.fill);
    if(this.scene.environment===this.environment.texture)this.scene.environment=null;
    this.environment.dispose();
    this.background.geometry.dispose();
    this.background.material.dispose();
    this.key.dispose();
    this.rim.dispose();
    this.fill.dispose();
  }
}
