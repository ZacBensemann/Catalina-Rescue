import * as THREE from 'three';

// One linear HDR capture. The sharper mip levels are visible on glass and
// polished cowls, while rough paint integrates the sky and ocean gradients.
const fragment = /* glsl */ `
  varying vec3 vDirection;
  void main(){
    vec3 d=normalize(vDirection);
    vec3 sun=normalize(vec3(.54,.32,-.78));
    float facing=max(dot(d,sun),0.);
    float h=abs(d.y);
    // Project both layers in world space so features cross cube seams.
    vec2 p=d.xz/(.46+h);
    vec3 col;
    if(d.y>=0.){
      col=mix(vec3(.84,.89,.89),vec3(.11,.405,.775),smoothstep(0.,.75,h));
      // Broad trade-wind banks with scalloped, sunlit rims.
      float bank=sin(p.x*5.+sin(p.y*4.))+.72*sin(p.y*9.-p.x*2.);
      bank+=.32*sin(dot(p,vec2(14.,19.)))+.18*sin(dot(p,vec2(-31.,24.)));
      float cover=smoothstep(.54,1.06,bank)*smoothstep(.025,.16,h);
      float rim=1.-smoothstep(1.,1.6,bank);
      vec3 cloud=vec3(.70,.79,.88)+vec3(.5,.43,.33)*rim*(.45+facing);
      col=mix(col,cloud,.60*cover);
      col+=vec3(6.4,5.65,4.55)*pow(facing,1024.);
    }else{
      col=mix(vec3(.11,.54,.63),vec3(.024,.188,.33),smoothstep(0.,.5,h));
      // Broken shallow shelves, separated by deep water.
      float shelf=sin(p.x*6.+1.8*sin(p.y*3.))+.43*sin(p.y*12.+p.x*5.);
      float reef=1.-smoothstep(.07,.42,abs(shelf));
      col+=vec3(.043,.145,.097)*reef*smoothstep(.045,.32,h);
      float path=max(dot(d,sun*vec3(1.,-1.,1.)),0.);
      col+=vec3(.83,.74,.54)*pow(path,115.)*(.6+.4*sin(165.*h+7.*p.x));
    }
    // Bright marine haze makes the sky/water break legible on curved metal.
    col=mix(col,vec3(.96,1.,.99),1.-smoothstep(0.,.044,h));
    col+=vec3(1.22,1.06,.78)*pow(facing,18.);
    // Offset the extra cloud and reef energy to retain the old spherical
    // mean in linear RGB (approximately .271, .487, .651).
    gl_FragColor=vec4(col*vec3(.907,.967,.987),1.);
  }
`;

/** The caller owns the returned target and assigns its texture to scene.environment. */
export function buildMarineEnvironment(renderer:THREE.WebGLRenderer):THREE.WebGLRenderTarget{
  const pmrem=new THREE.PMREMGenerator(renderer);
  const scene=new THREE.Scene();
  const box=new THREE.BoxGeometry(10,10,10);
  const material=new THREE.ShaderMaterial({
    name:'MarineEnvironment',
    side:THREE.BackSide,depthTest:false,depthWrite:false,
    vertexShader:/* glsl */ `
      varying vec3 vDirection;
      void main(){
        vDirection=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:fragment
  });
  scene.add(new THREE.Mesh(box,material));
  try{
    // PMREM already filters by roughness. Keep the finest level sharp.
    return pmrem.fromScene(scene);
  }finally{
    box.dispose();
    material.dispose();
    pmrem.dispose();
  }
}
