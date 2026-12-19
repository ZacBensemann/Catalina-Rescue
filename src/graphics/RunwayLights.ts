import {AdditiveBlending, BufferGeometry, Float32BufferAttribute, Points, ShaderMaterial, type Object3D} from 'three';

/** NZMK's paved strip, in the airport group's coordinates (+Z towards 02).
 * Tasman supplies the field elevation, runway rotation and night visibility.
 * One point per fixture, including the two faces of each threshold lamp. */
export function createRunwayLights():Object3D {
  const positions:number[]=[], ends:number[]=[];
  const light=(x:number,z:number,end=0)=>{
    positions.push(x,.33,z);
    ends.push(end);
  };
  const south=420.5, north=-390.5;
  // Keep white edge lights out of the coloured end bars.
  for(let i=1;i<27;i++){
    const z=north+(south-north)*i/27;
    light(-7,z);
    light(7,z);
  }
  for(const x of [-6,-3.6,-1.2,1.2,3.6,6]){
    light(x,south,1);
    light(x,north,-1);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('endSign',new Float32BufferAttribute(ends,1));
  const material=new ShaderMaterial({
    transparent:true,
    blending:AdditiveBlending,
    depthWrite:false,
    vertexShader: /* glsl */ `
      attribute float endSign;
      varying vec4 lamp;
      varying vec2 spread;
      void main(){
        vec4 world=modelMatrix*vec4(position,1.);
        vec3 eye=cameraPosition-world.xyz;
        float rangeM=max(1.,length(eye));
        // Hold a small visible core at approach distances. Reduce intensity
        // as spacing compresses, so the two rows do not merge into a flare.
        float closeUp=1./(1.+rangeM/100.);
        float distant=smoothstep(850.,2500.,rangeM);
        spread=vec2(0.);
        gl_PointSize=4.5+15.*closeUp;
        gl_Position=projectionMatrix*viewMatrix*world;
        float fade=1.-smoothstep(3000.,7800.,rangeM);
        float facing=endSign*dot(eye,modelMatrix[2].xyz)/rangeM;
        if(endSign==0.){
          // On final several white lights share a pixel with the end bars.
          float nearBar=smoothstep(280.,405.5,abs(position.z-15.));
          float power=mix(1.,.55-.38*nearBar,distant);
          lamp=vec4(1.,.9,.73,power*fade/(1.+rangeM/650.));
        }else{
          // Green towards arriving pilots, red when seen down the runway.
          vec3 colour=facing>0.?vec3(.01,1.,.17):vec3(1.,.015,.004);
          // Spread the distant glow across the strip, including in a bank.
          // Keep the fixtures and their depth tests at their true positions.
          vec2 across=modelViewMatrix[0].xy*vec2(1.,-1.);
          spread=across/max(.001,length(across))*.88*distant;
          gl_PointSize+=3.*distant;
          colour=mix(colour,facing>0.?vec3(0.,1.,.035):vec3(1.,.003,0.),distant);
          float power=mix(1.,.64,distant);
          lamp=vec4(colour,power*fade*smoothstep(0.,.45,abs(facing))/(1.+rangeM/1800.));
        }
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec4 lamp;
      varying vec2 spread;
      void main(){
        vec2 p=2.*gl_PointCoord-1.;
        float alongBar=dot(p,spread);
        float r2=dot(p,p)-alongBar*alongBar;
        float core=1.-smoothstep(.008,.15,r2);
        float halo=.22*pow(max(0.,1.-r2),4.)*(1.-smoothstep(.5,.77,alongBar*alongBar));
        gl_FragColor=vec4(lamp.rgb,lamp.a*(.78*core+halo));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const lights=new Points(geometry,material);
  lights.name='NZMK runway 02/20';
  return lights;
}
