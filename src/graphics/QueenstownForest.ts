import {BufferGeometry,Color,DataTexture,DoubleSide,Float32BufferAttribute,InstancedMesh,
  LinearFilter,LinearMipmapLinearFilter,Matrix4,MeshLambertMaterial,Object3D,type Scene} from 'three';

// One mesh per silhouette. Both share the same bark and crown lighting.
// Stagger the tiers so that views down from the cockpit show broken edges.
function tree(pine:boolean){
  const positions:number[]=[],colors:number[]=[],indices:number[]=[];
  function vertex(x:number,y:number,z:number,r:number,g:number,b:number){
    positions.push(x,y,z);
    colors.push(r,g,b);
    return positions.length/3-1;
  }
  for(let i=0;i<3;i++){
    const a=i*Math.PI*2/3,x=Math.sin(a),z=Math.cos(a);
    vertex(x*.49,-2,z*.49,.5,.16,.13);
    vertex(x*.31,5,z*.31,.32,.12,.09);
    const j=2*i,k=(j+2)%6;
    indices.push(j,k,j+1,j+1,k,k+1);
  }
  function ring(y:number,r:number,phase:number,light:number){
    const start=positions.length/3;
    for(let i=0;i<4;i++){
      const a=phase+i*Math.PI/2;
      const l=light*(i%2 ? .84 : 1);
      vertex(r*Math.sin(a),y+(i%2 ? .62 : -.45),r*Math.cos(a),l,l,l*.93);
    }
    return start;
  }
  function cap(start:number,tip:number,up:boolean){
    for(let i=0;i<4;i++){
      const a=start+i,b=start+(i+1)%4;
      indices.push(tip,up?a:b,up?b:a);
    }
  }
  if(pine){
    for(const [y,r,phase,top,light] of [[3.6,6.2,0,14,.58],[8.4,4.7,.74,20,.95]]){
      const band=ring(y,r,phase,light);
      cap(band,vertex(0,y-1.3,0,.16,.22,.27),false);
      cap(band,vertex(.42,top,-.28,1.54,1.37,.97),true);
    }
  }else{
    const lo=ring(4.4,5.8,0,.58),hi=ring(11,5.1,.64,1.12);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      indices.push(lo+i,lo+j,hi+i,hi+i,lo+j,hi+j);
    }
    cap(lo,vertex(0,2.9,0,.19,.25,.22),false);
    cap(hi,vertex(.81,15.5,-.7,1.59,1.43,.89),true);
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(positions,3));
  geo.setAttribute('color',new Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const needles=[0x25443d,0x27483a,0x315344,0x26463d];
const beech=[0x485b34,0x435a3d,0x365342,0x586938];
const autumn=[0xc8892e,0xe9ae3b,0xadb044,0xe8bb50];
type Height=(x:number,z:number)=>number|null;
type Ground={grid:Float32Array,rgb:Float32Array};

// Stain the four surrounding terrain vertices with the understorey at
// build time. Repeated stands converge on a common deep green rather than
// multiplying down to black. Keep charts, height samples and streets intact.
function understorey({grid,rgb}:Ground,x:number,z:number,strength:number){
  const u=(x+24000)/80,v=(z+40000)/80,i=Math.floor(u),j=Math.floor(v);
  for(let a=i;a<=i+1;a++)for(let b=j;b<=j+1;b++){
    const k=b*601+a;
    if(grid[k]<24 || inTown(a*80-24000,b*80-40000,grid[k]))continue;
    const weight=strength*(1-Math.abs(u-a))*(1-Math.abs(v-b));
    rgb[3*k]+=(.021-rgb[3*k])*weight;
    rgb[3*k+1]+=(.051-rgb[3*k+1])*weight;
    rgb[3*k+2]+=(.026-rgb[3*k+2])*weight;
  }
}

// QueenstownDistrict builds up to 128 m above Wakatipu. Reserve a further
// hillside margin around the lots and the roads linking the two shores.
function inTown(x:number,z:number,h:number){
  return h<165 && x> -7450 && x<420 && z> -1900 && z<1950;
}

// Layer uneven evergreen silhouettes from back to front. Darken the lower
// boughs and leave gaps between crowns so a distant belt has a ragged skyline.
function canopyTexture(rand:()=>number){
  const pixels=new Uint8Array(192*96*4);
  for(let row=0;row<3;row++)for(let i=0;i<10;i++){
    const cx=9+i*19+rand()*10-5;
    const top=Math.floor(93-row*17-rand()*19);
    const broad=9+rand()*8;
    const tint=.86+rand()*.35;
    for(let y=0;y<top;y++){
      const t=y/top;
      const width=broad*Math.min(1,1.58*(1-t))*(.67+.26*rand()+.13*Math.cos(y*.93));
      for(let x=Math.max(0,Math.ceil(cx-width));x<192 && x<=cx+width;x++){
        const k=(y*192+x)*4;
        const value=tint*(.15+.85*t)*(.72+rand()*.33+.15*(x-cx)/width);
        pixels[k]=Math.min(255,230*value);
        pixels[k+1]=Math.min(255,216*value);
        pixels[k+2]=Math.min(255,196*value+14);
        pixels[k+3]=255;
      }
    }
  }
  // Scalloped beech and smaller crowns in front of the dark pines. Derive
  // leaf flecks from pixel coordinates to preserve the grove random stream.
  for(const [cx,cy,r] of [[18,35,12],[40,25,16],[59,39,11],[112,32,15],[133,26,11],[161,42,13]]){
    for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){
      const k=((cy+dy)*192+cx+dx)*4;
      const grain=(Math.imul(k,0x9e3779b1)>>>24)/255;
      if(dx*dx+dy*dy>r*r*(.7+.22*grain+.13*Math.sin(dx+dy*.5)))continue;
      const l=.51+.36*dy/r+.13*dx/r+.33*grain;
      pixels[k]=Math.min(255,223*l);
      pixels[k+1]=Math.min(255,245*l);
      pixels[k+2]=155*l;
      pixels[k+3]=255;
    }
  }
  const tex=new DataTexture(pixels,192,96);
  tex.generateMipmaps=true;
  tex.minFilter=LinearMipmapLinearFilter;
  tex.magFilter=LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

// Forest blocks follow contours below the exposed alpine ridges. Each row
// describes a grove centre, two radii and the direction of the long axis.
const belts=[
  [-10400,2400,1840,580,-.83],[-8930,1290,1330,570,-.43],[-7820,260,1150,610,-.91],
  [-5530,200,1370,420,-1.16],[-4080,-260,1390,450,-.52],[-2870,-1110,1320,420,-.28],
  [-2440,2010,1380,430,-.74],[-1520,2270,1250,460,.71],[-720,1280,910,350,.37],
  [2270,2050,2330,510,1.41],[3330,-590,1660,390,-.61],[610,-2130,1660,480,-.43],
  [-12400,1940,2050,620,.25],[-760,4320,1990,610,1.12],[4890,-5320,1960,640,-.93]
];
const outskirts=[
  // Lower, broken foothill woods linking the larger stands on the bay
  // approach, the Kelvin Heights peninsula and the Remarkables foothills.
  [-11360,3380,1150,280,-.25],[-9440,2410,1180,280,-.53],[-7720,1300,960,310,-.4],
  [-5480,2380,470,175,-.13],[-3440,2520,880,250,-.76],[-2580,3160,820,245,.33],
  [-640,1750,870,270,.9],[1140,2890,1360,320,1.18],[1590,5070,1660,310,1.36],
  [1540,7780,1680,370,1.41],[-8200,6890,1440,395,-.45],
  // Along the Shotover valley and east of the airfield.
  [-1920,-2890,1320,320,-.42],[1900,-3130,1250,410,-.34],
  [3280,-2140,1020,260,.28],[5580,-170,1480,305,.11],[7230,-2860,1380,340,-.42]
];

function canopy(scene:Scene,height:Height,detailed:boolean,rand:()=>number,ground?:Ground){
  // Three slanted fans overlap at the crown when seen from above. A third
  // more stands now fit in the same triangle budget as four-panel crosses.
  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  for(let i=0;i<3;i++){
    const a=i*Math.PI*2/3,c=Math.cos(a),s=Math.sin(a),k=4*i;
    for(const [x,y,z] of [[-36,-9,23],[36,-9,23],[-36,34,-9],[36,34,-9]]){
      positions.push(x*c-z*s,y,x*s+z*c);
    }
    uv.push(0,0,1,0,0,1,1,1);
    indices.push(k,k+1,k+2,k+2,k+1,k+3);
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(positions,3));
  geo.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mat=new MeshLambertMaterial({map:canopyTexture(rand),side:DoubleSide,alphaTest:.44});
  const capacity=detailed?8340:3636;
  const forest=new InstancedMesh(geo,mat,capacity);
  forest.count=0;
  forest.name='Queenstown · Mountainside stands';
  const matrix=new Matrix4(),color=new Color();
  function plant([cx,cz,length,depth,axis]:number[],spacing:number,fringeWood:boolean){
    const c=Math.cos(axis),s=Math.sin(axis);
    for(let i=-length;i<length;i+=spacing)for(let j=-depth;j<depth;j+=spacing){
      if(forest.count===capacity)return;
      const u=i+(rand()-.5)*spacing*.8,v=j+(rand()-.5)*spacing*.8;
      const x=cx+u*c-v*s,z=cz+u*s+v*c;
      const noise=Math.sin(x*.009+z*.006)*.21+Math.cos(z*.017-x*.008)*.16+rand()*.22;
      if((u/length)**2+(v/depth)**2+noise>.86 || (Math.abs(x)<1380 && Math.abs(z)<680))continue;
      if(Math.abs(.207912*x+.978148*z)<300)continue;
      const y=height(x,z);
      if(y===null || y<(fringeWood && z>1900?12:55) || y>760-95*rand())continue;
      if(y<165 && x> -6900 && x<0 && Math.abs(z)<1500)continue;
      const dx=((height(x+30,z)??0)-(height(x-30,z)??0))/60;
      const dz=((height(x,z+30)??0)-(height(x,z-30)??0))/60;
      if(dx*dx+dz*dz>.64)continue;
      const a=rand()*Math.PI,scale=(detailed?1.16:1.58)*(.84+.36*rand());
      const e=Math.cos(a)*scale,n=Math.sin(a)*scale;
      const size=.77+.5*rand(),tint=rand()+.42*Math.sin(x*.007+z*.014);
      const light=.85+.43*rand();
      // Consume the same samples even where the town or lake trims a row.
      if(inTown(x,z,y))continue;
      const radius=43*scale;
      if(y<110 && (!height(x+radius,z) || !height(x-radius,z) ||
        !height(x,z+radius) || !height(x,z-radius)))continue;
      const fringe=Math.min(1,(u/length)**2+(v/depth)**2);
      const growth=size*(1.08-.39*fringe)*(y<55?.65:1);
      // Shear the stand's footprint along the ground, keeping trunks vertical.
      matrix.set(e,0,-n,x, dx*e+dz*n,growth,dz*e-dx*n,y, n,0,e,z, 0,0,0,1);
      forest.setMatrixAt(forest.count,matrix);
      const broadleaf=y<240 && tint>.82;
      color.setHex(broadleaf?0x868841:tint<.2?0x507249:tint<.86?0x3d634a:0x637c43).multiplyScalar(light);
      forest.setColorAt(forest.count++,color);
      if(ground)understorey(ground,x,z,(detailed?.37:.65)*growth);
    }
  }
  for(const row of belts)plant(row,detailed?58:88,false);
  for(const row of outskirts)plant(row,detailed?72:109,true);
  if(forest.count)scene.add(forest);
  else {forest.dispose();geo.dispose();mat.map!.dispose();mat.dispose();}
}

/** Fixed stands, in metres relative to Queenstown airport and lake level.
 * The tree line falls on exposed slopes. Ribbons follow local contours,
 * with taller golden poplars interspersed along the water's edge. */
export function createQueenstownForest(scene:Scene,height:Height,detailed:boolean,ground?:Ground):void{
  let seed=0x539cf26a;
  function rand(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const material=new MeshLambertMaterial({vertexColors:true});
  const capacity=detailed?2000:750;
  const conifers=new InstancedMesh(tree(true),material,capacity);
  const deciduous=new InstancedMesh(tree(false),material,capacity);
  conifers.name='Queenstown · Pines';
  deciduous.name='Queenstown · Beech and poplars';
  conifers.count=deciduous.count=0;
  const dummy=new Object3D(),color=new Color();
  const clear=(x:number,z:number)=>Math.abs(x)>1310 || Math.abs(z)>610;
  for(let n=0;n<650 && conifers.count+deciduous.count<capacity*2;n++){
    // Bias toward the Frankton Arm and the Kawarau valley on departure.
    const basin=n%3===0,near=n%3===1;
    const x=basin ? -1400-rand()*5800 : (rand()-.5)*(near?8500:31000);
    const z=basin ? rand()*4400-1800 : (rand()-.5)*(near?7200:32000);
    const h=height(x,z);
    if(h===null || h<1 || h>755 || !clear(x,z))continue;
    const east=height(x+80,z),west=height(x-80,z);
    const north=height(x,z-80),south=height(x,z+80);
    const dx=(east??0)-(west??0),dz=(south??0)-(north??0);
    const slope=Math.hypot(dx,dz)/160;
    if(slope>.67)continue;
    const shore=h<48 && (h<12 || east===null || west===null || north===null || south===null);
    const pine=!shore && rand()<.62;
    const mesh=pine?conifers:deciduous;
    if(mesh.count>=capacity)continue;
    const angle=slope>.04 ? Math.atan2(dx,-dz) : rand()*Math.PI;
    const c=Math.cos(angle),s=Math.sin(angle);
    const size=.84+.42*rand(),span=42+rand()*118,depth=shore?11:23+rand()*36;
    const count=Math.ceil(span*(shore ? .22 : .38));
    for(let i=0;i<count && mesh.count<capacity;i++){
      const along=(2*rand()-1)*span;
      const across=(rand()+rand()-1)*depth+Math.sin(along*.034)*depth*.4;
      const tx=x+c*along-s*across,tz=z+s*along+c*across;
      if(!clear(tx,tz))continue;
      const y=height(tx,tz);
      if(y===null || y<1.5 || y>820-rand()*120 || Math.abs(y-h)>depth+15)continue;
      const gold=shore && y<36 && rand()<.76;
      const palette=gold?autumn:pine?needles:beech;
      const scale=size*(.72+.51*rand())*(1-.25*y/820);
      const width=scale*(gold ? .57 : 1);
      dummy.position.set(tx,y-.35,tz);
      dummy.rotation.y=rand()*Math.PI*2;
      dummy.scale.set(width,scale*(gold?1.46:1),width);
      dummy.updateMatrix();
      mesh.setMatrixAt(mesh.count,dummy.matrix);
      mesh.setColorAt(mesh.count++,color.setHex(palette[Math.floor(rand()*4)]).multiplyScalar(.77+.46*rand()));
    }
  }
  for(const mesh of [conifers,deciduous]){
    if(mesh.count)scene.add(mesh);
    else {mesh.geometry.dispose();mesh.dispose();}
  }
  if(!conifers.count && !deciduous.count)material.dispose();
  canopy(scene,height,detailed,rand,ground);
}
