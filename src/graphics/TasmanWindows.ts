import {AdditiveBlending, BufferAttribute, BufferGeometry, Color, InstancedMesh,
  Matrix4, MeshBasicMaterial, PlaneGeometry, Points, PointsMaterial, Vector3} from 'three';

// At approach distance a metre-wide pane can fall between pixel centres.
// Draw only the light scattered around that same window, on its outward side.
function distantGlow(panes:Matrix4[],colours:Color[]){
  const geometry=new BufferGeometry();
  const positions=new Float32Array(panes.length*3);
  const normals=new Float32Array(positions.length),rgb=new Float32Array(positions.length);
  const axis=new Vector3();
  for(let i=0;i<panes.length;i++){
    axis.setFromMatrixPosition(panes[i]).toArray(positions,3*i);
    axis.setFromMatrixColumn(panes[i],2).normalize().toArray(normals,3*i);
    colours[i].toArray(rgb,3*i);
  }
  geometry.setAttribute('position',new BufferAttribute(positions,3));
  geometry.setAttribute('normal',new BufferAttribute(normals,3));
  geometry.setAttribute('color',new BufferAttribute(rgb,3));
  const material=new PointsMaterial({
    vertexColors:true,transparent:true,blending:AdditiveBlending,opacity:.22,
    depthTest:true,depthWrite:false,fog:true,size:20,sizeAttenuation:true
  });
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <logdepthbuf_vertex>',`
      float rangeM=max(length(mvPosition.xyz),1.);
      float facing=dot(normalize(normalMatrix*normal),-mvPosition.xyz)/rangeM;
      float fade=smoothstep(500.,1250.,rangeM)*(1.-smoothstep(4300.,6500.,rangeM));
      // The projection of a 20 m halo, capped at 3.5 drawing-buffer pixels.
      float diameter=gl_PointSize*projectionMatrix[1][1];
      gl_PointSize=clamp(diameter,1.,3.5);
      vColor.rgb*=fade*smoothstep(.02,.46,facing)*clamp(diameter,0.,1.);
      #include <logdepthbuf_vertex>
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 offset=2.*gl_PointCoord-1.;
      float halo=max(0.,1.-dot(offset,offset));
      diffuseColor.a*=halo*halo*halo;
    `).replace('#include <fog_fragment>',`
      // Fade emitted light into fog. Adding fog colour itself would make
      // invisible windows glow blue through a squall.
      #ifdef USE_FOG
        #ifdef FOG_EXP2
          gl_FragColor.a*=exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
        #else
          gl_FragColor.a*=1.-smoothstep(fogNear,fogFar,vFogDepth);
        #endif
      #endif
    `);
  };
  const glow=new Points(geometry,material);
  glow.name='Motueka distant window light';
  glow.raycast=()=>{};
  return glow;
}

/** Warm, one-sided window panes on Motueka's existing houses. The airport
 * lights group owns the night switch and supplies the runway transform. */
export function tasmanWindows(
  houses:InstancedMesh,
  height:(x:number,z:number)=>number|null|undefined,
  runwayPosition:(cross:number,along:number)=>Vector3,
):InstancedMesh {
  const origin=runwayPosition(0,0);
  const across=runwayPosition(1,0).sub(origin);
  const back=runwayPosition(0,-1).sub(origin);
  const local=new Matrix4().makeBasis(across,new Vector3(0,1,0),back).setPosition(origin).invert();
  const wall=new Matrix4(),centre=new Vector3(),size=new Vector3(),paneSize=new Vector3();
  const panes:Matrix4[]=[], colours:Color[]=[];
  const amber=new Color(0xffa85a),linen=new Color(0xffdfaa);
  let seed=1938;
  const rand=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;

  for(let i=0;i<houses.count;i++){
    if(rand()>.24)continue;
    // The house batch consists of axis-aligned unit boxes in world space.
    houses.getMatrixAt(i,wall);
    centre.setFromMatrixPosition(wall);
    size.setFromMatrixScale(wall);
    const {x,y,z}=centre;
    if(y>65 || size.x<8 || size.z<8)continue;
    const cross=(x-origin.x)*across.x+(z-origin.z)*across.z;
    // Leave a continuous dark corridor along both extended centrelines.
    if(Math.abs(cross)<450+Math.max(size.x,size.z))continue;
    const tint=amber.clone().lerp(linen,rand()).multiplyScalar(.44+rand()*.42);
    const count=rand()<.48 ? 2 : 1;
    const start=Math.floor(rand()*4);
    for(let j=0;j<count;j++){
      const side=(start+j)%4;
      const nx=side===1?1:side===3?-1:0, nz=side===0?1:side===2?-1:0;
      const offset=(rand()-.5)*.55*(nx?size.z:size.x);
      const px=x+nx*(size.x*.5+.04)+nz*offset;
      const pz=z+nz*(size.z*.5+.04)-nx*offset;
      const ground=height(px,pz);
      if(ground==null || ground<2 || y-ground<.85 || y-ground>3)continue;
      const pane=new Matrix4().makeRotationY(side*Math.PI/2);
      pane.scale(paneSize.set(1.45+rand()*.95,1.12,1)).setPosition(px,y+.18,pz);
      panes.push(pane.premultiply(local));
      colours.push(tint);
    }
  }
  // Opaque faces retain normal fog, terrain occlusion and perspective.
  const windows=new InstancedMesh(new PlaneGeometry(),new MeshBasicMaterial({fog:true}),panes.length);
  windows.name='Motueka house windows';
  for(let i=0;i<panes.length;i++){
    windows.setMatrixAt(i,panes[i]);
    windows.setColorAt(i,colours[i]);
  }
  windows.computeBoundingSphere();
  if(panes.length)windows.add(distantGlow(panes,colours));
  return windows;
}
