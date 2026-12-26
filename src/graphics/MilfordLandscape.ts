import * as T from 'three';
import {milfordStrip} from '../world/MilfordGrid.ts';

type Height=(x:number,z:number)=>number|null;
type Fall={x:number,z:number,dx:number,dz:number,rise:number,length:number,width:number};
const tau=Math.PI*2;
const {sin,cos}=Math;

// Broken crowns in unevenly lit tiers. A shaded buttress runs into the
// ground so a trunk stays rooted even on a steep, triangulated hillside.
function canopy(detailed:boolean){
  const points:number[]=[],index:number[]=[],colors:number[]=[];
  function vertex(x:number,y:number,z:number,r:number,g=r,b=r){
    points.push(x,y,z);
    colors.push(r,g,b);
    return points.length/3-1;
  }
  function crown(x:number,y:number,z:number,r:number,phase:number){
    const bottom=vertex(x,y-r,z,.14,.19,.2);
    const top=vertex(x+.12*r,y+.94*r,z-.15*r,1.39,1.31,.98);
    const n=detailed?5:4;
    for(let i=0;i<n;i++){
      const a=i*tau/n+phase;
      const lift=(i%2-.53)*.33;
      const k=vertex(x+r*sin(a),y+r*lift,z+r*cos(a),.71+lift,.8+lift,.73);
      const next=top+1+(i+1)%n;
      index.push(top,k,next,bottom,next,k);
    }
  }
  const trunk=vertex(0,9,0,.24,.16,.11);
  for(let i=0;i<3;i++){
    const k=vertex(.83*sin(i*tau/3),-4,.83*cos(i*tau/3),.28,.19,.14);
    index.push(trunk,k,trunk+1+(i+1)%3);
  }
  crown(-1.6,10,1.5,6.9,.13);
  crown(1.4,15,-.7,5.7,.68);
  if(detailed)crown(4.6,9,1.9,4.1,1.72);
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

function forest(scene:T.Scene,height:Height,detailed:boolean,falls:Fall[],random:()=>number){
  const capacity=detailed?3000:1810;
  const trees=new T.InstancedMesh(canopy(detailed),new T.MeshLambertMaterial({vertexColors:true,emissive:0x183323}),capacity);
  const matrix=new T.Matrix4(),size=new T.Vector3(),tint=new T.Color();
  const hues=[0x608d45,0x8caa54,0x458457,0x42734b,0x659745,0x95ae60,0x487553];
  let count=0;
  // Bias towards the near sound, then follow both shores and the Cleddau valley.
  for(let i=0;i<3400 && count<capacity;i++){
    const radius=i%3===0?1650:i%3===1?4900:10700;
    const cx=(random()*1.8-1.28)*radius,cz=(random()*1.9-1.4)*radius;
    const centre=height(cx,cz);
    if(centre===null || centre>875)continue;
    const spread=29+random()*47;
    const base=hues[Math.floor(random()*hues.length)];
    for(let j=0;j<23 && count<capacity;j++){
      const angle=j*2.4,dist=spread*Math.sqrt(random());
      const x=cx+sin(angle)*dist,z=cz+cos(angle)*dist;
      const h=height(x,z);
      if(!h || h<2 || h>810+95*sin(x*.014+cos(z*.01)))continue;
      const {cross,along}=milfordStrip(x,z);
      if(Math.abs(cross)<185 && Math.abs(along)<2100 || Math.abs(cross)<345 && Math.abs(along)<735)continue;
      if(falls.some(f=>Math.hypot(x-f.x-f.dx*f.length*.5,z-f.z-f.dz*f.length*.5)<f.length*.5+24))continue;
      const sx=(height(x+8,z)??0)-(height(x-8,z)??0);
      const sz=(height(x,z+8)??0)-(height(x,z-8)??0);
      const slope=Math.hypot(sx,sz)/16;
      if(slope>1.2)continue;
      const w=.75+random()*.93;
      const scale=(.95+random()*.68)*(1-.26*slope)*(1-h/3000);
      size.set(w*scale,scale*(.86+random()*.65),scale*(2.36-w*.7));
      matrix.makeRotationY(random()*tau).scale(size).setPosition(x,h,z);
      trees.setMatrixAt(count,matrix);
      tint.setHex(j%4?base:hues[Math.floor(random()*hues.length)]).multiplyScalar(.72+random()*.56);
      trees.setColorAt(count++,tint);
    }
  }
  trees.count=count;
  trees.name='Milford · silver beech canopy';
  scene.add(trees);
  return (night:boolean)=>trees.material.emissive.setScalar(night?.025:1).multiply(baseGlow);
}

const baseGlow=new T.Color(0x183323);

// Bake four silhouettes of overlapping beech crowns into a mipmapped atlas.
// This keeps the continuous lower forest to two triangles per stand.
function woodlandAtlas(random:()=>number){
  const size=128,data=new Uint8Array(4*size*size*4);
  for(let variant=0;variant<4;variant++){
    for(let tier=0;tier<5;tier++)for(let n=0;n<12;n++){
      const x=16+random()*96;
      const y=102-tier*17+random()*14-Math.abs(x-64)*.52;
      const r=7+random()*9,light=(1-tier*.14)*(.6+random()*.4);
      for(let j=Math.max(1,Math.floor(y-r));j<=Math.min(126,y+r);j++){
        for(let i=Math.floor(x-r);i<=x+r;i++){
          const a=(i-x)/r,b=(j-y)/r,q=a*a+b*b;
          if(q>.83+.17*random())continue;
          const k=4*(variant*size+i+j*size*4);
          const l=light*(.49+.29*b+.12*a+.2*random())*(1-.4*q);
          data[k]=l*210;data[k+1]=l*255;data[k+2]=l*146+21;data[k+3]=255;
        }
      }
    }
  }
  const atlas=new T.DataTexture(data,size*4,size);
  atlas.generateMipmaps=true;
  atlas.magFilter=T.LinearFilter;
  atlas.minFilter=T.LinearMipmapLinearFilter;
  atlas.needsUpdate=true;
  return atlas;
}

function woodland(scene:T.Scene,height:Height,detailed:boolean,falls:Fall[],random:()=>number){
  const capacity=detailed?31500:19500;
  const atlas=woodlandAtlas(random);
  const mat=new T.MeshBasicMaterial({map:atlas,alphaTest:.47});
  mat.addEventListener('dispose',()=>atlas.dispose());
  mat.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      vMapUv.x=(vMapUv.x+float(gl_InstanceID%4))*.25;
    `).replace('#include <project_vertex>',`
      vec4 mvPosition=modelViewMatrix*instanceMatrix[3];
      float scale=smoothstep(38.,115.,-mvPosition.z);
      mvPosition.xy+=vec2(instanceMatrix[0].x,instanceMatrix[1].y)*vec2(position.x,position.y+.27)*scale;
      gl_Position=projectionMatrix*mvPosition;
    `);
  };
  const stands=new T.InstancedMesh(new T.PlaneGeometry(),mat,capacity);
  const matrix=new T.Matrix4(),tint=new T.Color();
  let count=0;
  // Follow the entire sound rather than a circular scatter near the airport.
  for(let i=0;i<capacity*6 && count<capacity;i++){
    const z=2500-random()*16400;
    const x=.78*z+Math.sin(z*.00091)*510+(random()-.5)*5940;
    const h=height(x,z);
    if(h===null || h<5 || h>850+sin(z*.008+x*.005)*96)continue;
    const {cross,along}=milfordStrip(x,z);
    if(Math.abs(cross)<185 && Math.abs(along)<2100 || Math.abs(cross)<355 && Math.abs(along)<750)continue;
    const sx=(height(x+16,z)??0)-(height(x-16,z)??0);
    const sz=(height(x,z+16)??0)-(height(x,z-16)??0);
    const slope=Math.hypot(sx,sz)/32;
    const grove=.5+.25*sin(x*.009+z*.013)+.25*sin(x*.019-z*.005);
    if(slope>1+grove*.65 || falls.some(f=>Math.hypot(x-f.x-f.dx*f.length*.5,z-f.z-f.dz*f.length*.5)<f.length*.5+65))continue;
    const w=(55+random()*45)*(detailed?1:1.21);
    matrix.makeScale(w,32+random()*26,1).setPosition(x,h,z);
    stands.setMatrixAt(count,matrix);
    tint.setRGB(.105+.15*grove,.235+.135*grove,.13-.03*grove).multiplyScalar(.69+random()*.58);
    stands.setColorAt(count++,tint);
  }
  stands.count=count;
  stands.name='Milford · coastal forest';
  scene.add(stands);
  return (night:boolean)=>mat.color.setScalar(night?.065:1);
}

// A few black-backed gulls banking over the sound. Shared wing mesh,
// with flapping and banking evaluated for each bird in the vertex shader.
function gulls(scene:T.Scene,height:Height,detailed:boolean,random:()=>number){
  const p:number[]=[],colors:number[]=[],index:number[]=[],ids:number[]=[];
  let count=0;
  for(const [x,z] of [[-1350,-1240],[-3820,-5490],[-6470,-7030]]){
    let px=x,pz=z,clear=false;
    for(let i=0;i<140;i++){
      const r=75*Math.sqrt(i);
      px=x+r*sin(i*2.4);pz=z+r*cos(i*2.4);
      clear=true;
      for(let dx=-180;dx<=180;dx+=60)for(let dz=-180;dz<=180;dz+=60){
        if((height(px+dx,pz+dz)??0)>12)clear=false;
      }
      if(clear)break;
    }
    if(!clear)continue;
    const n=detailed?18:9;
    for(let i=0;i<n;i++){
      const start=p.length/3;
      const phase=i*.12+random()*.14,radius=73+random()*68;
      const y=41+random()*62;
      function v(a:number,b:number,c:number,lum:number){
        p.push(a,b,c);
        colors.push(lum,lum,lum*1.06);
        ids.push(px,y,pz,phase,radius);
      }
      v(0,.13,-.54,.92);v(0,-.05,.48,.76);
      for(const sign of [-1,1]){
        v(.14*sign,0,-.17,.91);v(.54*sign,.14,-.22,.18);
        v(1.06*sign,.02,.07,.045);v(.54*sign,.15,.11,.09);
        const k=p.length/3-4;
        index.push(start,k,start+1,k,k+1,k+3,k+3,k+1,k+2,k,k+3,start+1);
      }
      count++;
    }
  }
  if(!count)return;
  const g=new T.BufferGeometry(),data=new T.InterleavedBuffer(new Float32Array(ids),5);
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  g.setAttribute('orbit',new T.InterleavedBufferAttribute(data,4,0));
  g.setAttribute('radius',new T.InterleavedBufferAttribute(data,1,4));
  g.setIndex(index);
  const time={value:0};
  const mat=new T.MeshBasicMaterial({side:T.DoubleSide,vertexColors:true});
  mat.onBeforeCompile=shader=>{
    shader.uniforms.birdTime=time;
    shader.vertexShader='attribute vec4 orbit; attribute float radius; uniform float birdTime;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      float a=orbit.w+birdTime*.132;
      float flap=sin(birdTime*13.+radius)*smoothstep(.24,.9,sin(birdTime*1.5+radius));
      float bank=.19+.15*cos(a);
      vec3 localBird=position;
      localBird.y+=.46*flap*abs(position.x)-bank*position.x;
      vec3 transformed=orbit.xyz+vec3(cos(a)*(radius+localBird.x)+sin(a)*localBird.z,
        7.*sin(a*2.+radius)+localBird.y,sin(a)*(radius+localBird.x)-cos(a)*localBird.z);
    `);
  };
  const birds=new T.Mesh(g,mat);
  birds.frustumCulled=false;
  birds.name='Milford · gulls';
  scene.add(birds);
  return (t:number,night:boolean,pilot:T.Vector3)=>{
    birds.visible=!night && Math.abs(pilot.x+4000)<8000 && Math.abs(pilot.z+4000)<8500;
    time.value=t;
  };
}

// Fit an uphill transect from the nearest steep coast, rather than placing
// vertical planes through a coarse 80 m DEM. Start at the spray pool.
function locate(height:Height,cx:number,cz:number,rise:number,width:number){
  let best:Fall|undefined,score=Infinity;
  for(let iz=-14;iz<=14;iz++)for(let ix=-14;ix<=14;ix++){
    const x=cx+ix*32,z=cz+iz*32;
    const distance=Math.hypot(x-cx,z-cz);
    if(distance>435 || height(x,z)!==null)continue;
    for(let n=0;n<24;n++){
      const dx=sin(tau*n/24),dz=cos(tau*n/24);
      if(height(x-dx*36,z-dz*36)!==null || !height(x+dx*40,z+dz*40))continue;
      let prev=0;
      for(let d=10;d<=460;d+=10){
        const y=height(x+dx*d,z+dz*d)??0;
        if(y<prev-1)break;
        if(y>=rise){
          const length=d-10+10*(rise-prev)/(y-prev);
          const cost=distance+length*1.8;
          if(cost<score){
            best={x,z,dx,dz,length,rise,width};
            score=cost;
          }
          break;
        }
        prev=y;
      }
    }
  }
  return best;
}

function cascades(scene:T.Scene,height:Height,falls:Fall[],detailed:boolean,random:()=>number){
  const points:number[]=[],uv:number[]=[],mist:number[]=[],index:number[]=[];
  function vertex(x:number,y:number,z:number,u:number,v:number,size=0,phase=0){
    points.push(x,y,z);uv.push(u,v);mist.push(size,phase);
    return points.length/3-1;
  }
  for(const f of falls){
    const {x,z,dx,dz,width,rise,length}=f;
    const rows=detailed?64:36,columns=detailed?10:6;
    for(let j=0;j<=rows;j++){
      const t=j/rows,d=t*length;
      const turn=width*(.085*sin(11*t)+.14*sin(5*t))*sin(t*Math.PI);
      const span=width*(.56+.44*(1-t)**2+.13*sin(t*7.2));
      for(let i=0;i<=columns;i++){
        const side=i*2/columns-1;
        const lateral=side*span+turn;
        const px=x+dx*d+dz*lateral,pz=z+dz*d-dx*lateral;
        const ground=height(px,pz)??0;
        const widthLift=Math.min(1,ground/45);
        const y=ground+.62+widthLift*(2.2+(1-side*side)*(3.8+rise*.065*sin(t*Math.PI)));
        const k=vertex(px,y,pz,side,t);
        if(i && j)index.push(k-columns-2,k-columns-1,k,k-columns-2,k,k-1);
      }
    }
    // One draw for waterfall sheets and translucent view-facing spray.
    // At Bowen the plunge pool feeds a shallow stream. Emit mist at the
    // foot of the steep drop, with lighter spray at the river mouth.
    let pool=0;
    while(pool<length*.6 && (height(x+dx*pool,z+dz*pool)??0)<18)pool+=5;
    for(let i=0;i<(detailed?31:14);i++){
      const side=(random()-.5)*width*1.8,off=random()*28;
      const d=(i%4?pool:0)-off;
      const px=x+dx*d+dz*side,pz=z+dz*d-dx*side;
      const size=(14+random()*27)*(i%4?1:.55),phase=random(),py=(height(px,pz)??0)+3;
      const k=vertex(px,py,pz,-1,-1,size,phase);
      vertex(px,py,pz,1,-1,size,phase);
      vertex(px,py,pz,1,1,size,phase);
      vertex(px,py,pz,-1,1,size,phase);
      index.push(k,k+1,k+2,k,k+2,k+3);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setAttribute('mist',new T.Float32BufferAttribute(mist,2));
  geo.setIndex(index);
  geo.computeBoundingSphere();
  geo.boundingSphere!.radius+=90;
  const uniforms={...T.UniformsUtils.clone(T.UniformsLib.fog),clock:{value:0},light:{value:1}};
  const mat=new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,fog:true,depthWrite:false,transparent:true,forceSinglePass:true,
    vertexShader:`
      attribute vec2 mist;
      uniform float clock;
      varying vec2 vSheet;
      varying float vSpray;
      #include <fog_pars_vertex>
      void main(){
        vSheet=uv;
        vSpray=-1.;
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        if(mist.x>0.){
          float t=fract(mist.y+.29*clock);
          vSpray=sin(3.14159*t);
          mvPosition+=viewMatrix*vec4(-t*33.,t*(21.+mist.x*.64),t*12.,0.);
          mvPosition.xy+=uv*mist.x*(.47+.74*t);
        }
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      uniform float clock,light;
      varying vec2 vSheet;
      varying float vSpray;
      #include <fog_pars_fragment>
      float hash(vec2 p){
        vec3 v=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
        v+=dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      float drift(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
                   mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main(){
        float alpha,tone;
        if(vSpray>=0.){
          float wisps=drift(vSheet*3.-vec2(clock*.48,clock*.69));
          alpha=(1.-smoothstep(.0,.84,dot(vSheet,vSheet)))*vSpray*(.1+.25*wisps);
          tone=.88;
        }else{
          float v=vSheet.y;
          float down=1.-sqrt(max(.001,1.-v));
          float u=vSheet.x+.082*sin(v*11.+clock*.77)*(1.-v);
          float stream=drift(vec2(u*5.,down*8.+clock*1.75));
          float lace=drift(vec2(u*19.+stream,down*17.+clock*3.7));
          float veil=.48*stream+.52*lace;
          float edge=1.-smoothstep(.46,1.,abs(u)+.41*(.46-veil));
          alpha=edge*smoothstep(.0,.08,v)*(1.-smoothstep(.94,1.,v))*(.32+.64*smoothstep(.19,.68,veil));
          tone=.38+.81*veil;
        }
        gl_FragColor=vec4(vec3(.78,.93,1.)*tone*light,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  });
  const water=new T.Mesh(geo,mat);
  water.name='Milford · waterfall veils and spray';
  water.userData.falls=falls;
  scene.add(water);
  return (time:number,night:boolean)=>{
    uniforms.clock.value=time;
    uniforms.light.value=night?.045:.94;
  };
}

export function createMilfordLandscape(scene:T.Scene,height:Height,detailed:boolean){
  let seed=76281;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const falls=[
    locate(height,227,-914,162,35),
    locate(height,-4128,-7130,151,49)
  ].filter((f):f is Fall=>!!f);
  const waterfall=falls.length?cascades(scene,height,falls,detailed,random):undefined;
  const near=forest(scene,height,detailed,falls,random);
  const far=woodland(scene,height,detailed,falls,random);
  const birds=gulls(scene,height,detailed,random);
  return (time:number,night:boolean,pilot:T.Vector3)=>{
    waterfall?.(time,night);
    near(night);
    far(night);
    birds?.(time,night,pilot);
  };
}
