import * as T from 'three';
import type {FoliageWind} from '../world/Tasman.ts';

/** World-space tufts along NZMK's two mown shoulders. Keep independent of
 * the airfield's obstacle seed and the runway's coloured threshold lights. */
export function createAirfieldVerge(wind:FoliageWind,runwayPosition:(cross:number,along:number,y:number)=>T.Vector3){
  let seed=824;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const vertices:number[]=[],normals:number[]=[],colors:number[]=[];
  for(let i=0;i<10;i++){
    // Short splayed outer leaves around a taller central crown.
    const angle=i*2.4, x=Math.cos(angle),z=Math.sin(angle);
    const inner=i<4;
    const root=inner ? .018 : .055+random()*.045;
    const reach=root+(inner ? .037 : .108)+random()*.058;
    const height=(inner ? .15 : .079)+random()*.073;
    const width=.016+random()*.018;
    vertices.push(root*x-width*z,0,root*z+width*x,
      root*x+width*z,0,root*z-width*x,reach*x,height,reach*z);
    // Soft canopy normals keep blade brightness close to the underlying turf.
    for(let j=0;j<3;j++)normals.push(x*.22,1,z*.22);
    // The exposed outer blades dry to straw before the protected crown.
    colors.push(.34,.4,.28, .48,.54,.43);
    if(inner)colors.push(.86,1,.85);
    else colors.push(1.2,1.03,.69);
  }
  const tuft=new T.BufferGeometry();
  tuft.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  tuft.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
  tuft.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const straw=new T.MeshStandardMaterial({side:T.DoubleSide,vertexColors:true,roughness:1});
  wind.bind(tuft,straw,y=>y*.44);
  const bindWind=straw.onBeforeCompile;
  straw.onBeforeCompile=(shader,renderer)=>{
    bindWind.call(straw,shader,renderer);
    // Settle distant leaves into the turf before they become isolated bright
    // pixels. Both faces of a thin grass blade receive the same diffuse light.
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vec3 offsetToEye=instanceMatrix[3].xyz-cameraPosition;
      transformed.y-=.33*smoothstep(2500.,19600.,dot(offsetToEye,offsetToEye));
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',`
      #include <normal_fragment_begin>
      normal *= faceDirection;
    `);
  };
  straw.customProgramCacheKey=()=>'motueka-verge-v1';
  const mesh=new T.InstancedMesh(tuft,straw,3200);
  mesh.name='Motueka grass verge';
  const pose=new T.Object3D(),color=new T.Color();
  const meadow=[0x727b42,0x818550,0x858644,0x737d45,0x9b9253];
  const cut=[0x999056,0x999553,0x878849,0x7f814b,0x89874b];
  let i=0;
  while(i<mesh.count){
    const side=random()<.5?-1:1;
    const along=random()*811-420.5;
    // Leave a half metre clear of the hard strip and stay inside the
    // shoulders, well clear of both the west grass runway and the apron.
    const edge=7.35+random()*6.9;
    const patch=3+Math.floor(random()*5);
    const margin=(edge-7.35)/6.9;
    const palette=margin<.36?cut:meadow;
    const tint=palette[Math.floor(random()*palette.length)];
    const height=.36+.34*margin+random()*.36;
    for(let j=0;j<patch && i<mesh.count;j++,i++){
      // Irregular ribbons along the direction of the mower rather than a
      // uniform scatter. Low, broad leaves blend into the cut shoulder.
      const cross=side*(edge+random()*.68-.34);
      pose.position.copy(runwayPosition(cross,along+random()*1.96-.98,11.018));
      pose.rotation.y=random()*Math.PI*2;
      const width=.84+random()*.54;
      pose.scale.set(width,height*(.78+random()*.4),width);
      pose.updateMatrix();
      mesh.setMatrixAt(i,pose.matrix);
      mesh.setColorAt(i,color.setHex(tint).multiplyScalar(.88+random()*.16));
    }
  }
  return mesh;
}
