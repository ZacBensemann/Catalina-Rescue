import * as T from 'three';

/** One tile of seamless, filtered canopy and pasture variation, generated once.
 * The 8 km field sheet and height raster are much coarser than a tree crown. */
function coverMap(){
  const side=256,values=new Float32Array(side*side);
  let seed=5321;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296-.5;
  for(const [n,weight] of [[8,.22],[32,.28],[64,.35],[128,.48],[256,.6]]){
    const table=Float32Array.from({length:n*n},random);
    for(let y=0;y<side;y++){
      const v=y*n/side,j=Math.floor(v),a=j*n,b=((j+1)%n)*n,fy=v-j;
      for(let x=0;x<side;x++){
        const u=x*n/side,i=Math.floor(u),k=(i+1)%n,fx=u-i;
        const top=table[a+i]+(table[a+k]-table[a+i])*fx;
        const base=table[b+i]+(table[b+k]-table[b+i])*fx;
        values[y*side+x]+=weight*(top+(base-top)*fy);
      }
    }
  }
  const map=new T.DataTexture(Uint8Array.from(values,v=>Math.min(255,Math.max(0,128+184*v))),side,side,T.RedFormat);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.magFilter=T.LinearFilter;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.needsUpdate=true;
  return map;
}

export function districtCanvas(detailed:boolean){
  const sheet=document.createElement('canvas');
  sheet.width=detailed?1024:512;
  sheet.height=sheet.width*2;
  const pen=sheet.getContext('2d')!;
  // Motueka occupies a single 2 x 4 km rectangle. Painter uses farm sheet units.
  pen.scale(sheet.width/256,sheet.height/512);
  pen.translate(-588.8,-76.8);
  return {sheet,pen};
}

export function tasmanSurface(map:T.Texture,turf:T.Texture,streets:HTMLCanvasElement){
  const town=new T.CanvasTexture(streets);
  town.anisotropy=4;
  const canopy=coverMap();
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:1,map});
  mat.addEventListener('dispose',()=>{town.dispose();canopy.dispose();});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.fieldGrain={value:turf};
    shader.uniforms.district={value:town};
    shader.uniforms.cover={value:canopy};
    const common='varying vec3 localLand;\n';
    shader.vertexShader=common+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      localLand=(modelMatrix*vec4(position,1.)).xyz;`);
    shader.fragmentShader=common+`
      uniform sampler2D fieldGrain;
      uniform sampler2D district;
      uniform sampler2D cover;
    `+shader.fragmentShader.replace('#include <map_fragment>',`
      float farm=smoothstep(.8,4.,localLand.y)*(1.-smoothstep(35.,110.,localLand.y));
      vec3 surface=texture2D(map,vMapUv).rgb;
      vec2 lot=(localLand.xz-vec2(600.,-3400.))/vec2(2000.,4000.);
      if(all(greaterThan(lot,vec2(0.))) && all(lessThan(lot,vec2(1.)))){
        vec4 yards=texture2D(district,vec2(lot.x,1.-lot.y));
        surface=mix(surface,yards.rgb,yards.a);
      }
      diffuseColor.rgb*=mix(vec3(1.),surface,farm);
      // Keep the same pattern across geometry tiles and soften through mipmaps.
      float grain=texture2D(cover,localLand.xz/1024.).r-.5;
      float forest=smoothstep(24.,115.,localLand.y)*(1.-smoothstep(850.,1300.,localLand.y));
      diffuseColor.rgb*=1.+grain*mix(.32,1.18,forest);
      if(vViewPosition.z<180. && farm>0.){
        vec3 blades=texture2D(fieldGrain,vMapUv*200.).rgb;
        float nearField=farm*(1.-smoothstep(45.,180.,vViewPosition.z));
        diffuseColor.rgb*=1.+(blades-.80)*1.45*nearField;
      }`);
  };
  return mat;
}
