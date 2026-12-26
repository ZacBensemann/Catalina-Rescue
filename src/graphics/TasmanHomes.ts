import {BufferGeometry,CanvasTexture,Float32BufferAttribute,InstancedBufferAttribute,InstancedMesh,Matrix4,
  MeshLambertMaterial,SRGBColorSpace,Vector3} from 'three';
import type {SceneryContacts} from '../world/SceneryContacts';

// The roof, long elevation and gable share one mipmapped sheet. Paint the
// narrow details here so a distant row of houses doesn't need extra geometry.
function paintHome(c:CanvasRenderingContext2D,brick:boolean){
  const rect=(colour:string,x:number,y:number,w:number,h:number)=>{
    c.fillStyle=colour;
    c.fillRect(x,y,w,h);
  };
  // Painted corrugated iron. Run the ribs down the slope and pick out the
  // cap, gutter and overlapping sheets with paired highlight/shadow lines.
  rect(brick?'#a1a3a4':'#b9bfc1',0,0,512,214);
  if(brick){
    // Overlapping concrete tiles laid in offset courses.
    for(let y=0;y<197;y+=18){
      for(let x=-(y%36);x<512;x+=36){
        rect('#36404c77',x,y,2,18);
        rect('#faf3db4a',x+2,y,3,18);
        rect('#27303d1c',x+26,y,10,18);
      }
      rect('#29334486',0,y,512,3);
      rect('#ffffff57',0,y+15,512,3);
    }
  }else{
    for(let x=0;x<512;x+=8){
      rect('#253b4b30',x,0,2,214);
      rect('#ffffff48',x+2,0,2,214);
    }
    for(let x=8;x<504;x+=62){
      rect('#32444b26',x,8,2,196);
      rect('#ffffff14',x+2,8,30,196);
      for(let y=23;y<198;y+=57)rect('#3b434886',x+1,y,2,2);
    }
    // Recessed skylights with a raised flashing lip.
    for(const x of [161,209]){
      rect('#273038a8',x-3,63,47,64);
      rect('#d8dddd',x,61,45,60);
      rect('#334650',x+4,65,37,52);
      rect('#7695a2',x+7,69,32,45);
      rect('#b7d2d7',x+7,69,32,12);
      rect('#293633',x+7,92,32,3);
    }
  }
  rect('#53616c',0,0,512,20);
  rect('#cdd1cf',0,0,512,16);
  rect('#e1e4df',0,10,512,2);
  rect('#354047',0,197,512,17);
  rect('#a9aeaa',0,201,512,3);

  function windowBay(x:number,y:number,w:number,h:number){
    rect('#2733307a',x-4,y-2,w+8,h+12);
    rect('#faf5e7',x-3,y-3,w+6,h+6);
    rect('#253741',x,y,w,h);
    rect('#688592',x+2,y+3,w-4,h*.4);
    rect('#415b66',x+2,y+h*.48,w-4,h*.46);
    rect('#b4cbcd',x+3,y+3,w-6,2);
    const count=brick?2:3;
    for(let i=1;i<count;i++)rect('#e9e5d7',x+w*i/count-2,y,4,h);
    if(brick)rect('#e9e5d7',x,y+h*.34,w,3);
    else for(const left of [x+2,x+w-13])rect('#efe0bd85',left,y+4,11,h-5);
    rect('#fdf8e4',x-6,y+h+1,w+12,4);
  }
  for(const gable of [false,true]){
    const top=gable?352:222, height=gable?152:116;
    // Night panes use the unchanged unit wall at ±.5. Leave a broad run
    // of glazing around local Y=0, clear of the entrance and foundations.
    const eave=top+(gable?36:0);
    rect(brick?'#e3c6a6':'#eeeade',0,top-8,512,height+16);
    for(let y=top;y<top+height;y+=brick?5:7){
      rect('#38342336',0,y,512,1);
      rect('#ffffff94',0,y+1,512,1);
      if(brick){
        for(let x=(y-top)%10;x<512;x+=13)rect('#765c424a',x,y,1,5);
      }
    }
    rect('#777b72',0,eave+94,512,30);
    rect('#494d46',0,eave+94,512,3);
    for(const x of [9,495])rect('#ffffed',x,eave,8,94);
    // Downpipes and the drip shadow at the foot of the wall.
    for(const x of [24,477]){
      rect('#363a3880',x+3,eave,6,101);
      rect('#98a19a',x,eave,6,103);
      rect('#ececde',x,eave,2,103);
    }
    windowBay(brick?67:98,eave+17,brick?136:108,40);
    windowBay(brick?228:244,eave+17,brick?116:108,40);
    if(gable&&brick){
      // Roll-up garage in a deep lintel, clear of the two night-lit bays.
      rect('#654f3e',352,eave+12,122,82);
      rect('#faf4e6',356,eave+10,118,84);
      rect('#596b71',362,eave+16,106,78);
      for(let y=20;y<94;y+=12){
        rect('#2d383b',362,eave+y,106,2);
        rect('#afbbba',362,eave+y+2,106,2);
      }
      for(let x=369;x<464;x+=25)rect('#223442',x,eave+23,17,8);
    }else if(gable){
      // Recessed entry with a projecting striped awning and timber posts.
      rect('#37302ba6',369,eave+10,105,86);
      rect('#424d4b',391,eave+12,64,82);
      rect('#647573',396,eave+17,54,77);
      rect('#233e49',402,eave+22,42,28);
      rect('#dfcb94',440,eave+58,5,5);
      for(const x of [369,465])rect('#fdf7dc',x,eave+8,8,87);
      rect('#e3dcc6',364,eave+4,116,12);
      for(let x=364;x<475;x+=18)rect('#47695f',x,eave+4,9,12);
      rect('#ddd7c7',362,eave+94,115,6);
      for(let i=0;i<3;i++)rect('#636960',236,top+13+i*5,40,3);
    }else windowBay(371,eave+17,90,brick?61:40);
    // Bake the shadow under the fascia, including the two pitched ends.
    for(let x=8;x<504;x++){
      const y=gable ? top+36*Math.abs(x-256)/248 : top;
      rect('#3b4547',x,y,1,5);
      rect('#171e2290',x,y+5,1,5);
      rect('#171e2236',x,y+10,1,5);
    }
  }
}

function homeAtlas(){
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=512;
  const c=canvas.getContext('2d')!;
  paintHome(c,false);
  c.translate(512,0);
  c.beginPath();c.rect(0,0,512,512);c.clip();
  paintHome(c,true);
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;
  map.anisotropy=2;
  return map;
}

// A separate deterministic sequence never advances the terrain or lighting RNG.
// Shortening the ridge turns the gable triangles into hipped roof ends. Keep
// the original eave footprint and the maximum ridge height for all profiles.
function roofProfiles(count:number){
  const data=new Float32Array(count*4);
  let seed=87413;
  const sample=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  for(let i=0;i<count;i++){
    data[i*4]=sample()>.46?.18+.21*sample():0;
    data[i*4+1]=(sample()-.5)*.22;
    data[i*4+2]=.21+sample()*.11;
    data[i*4+3]=Math.floor(sample()*8);
  }
  return new InstancedBufferAttribute(data,4);
}

function homeMaterial(){
  const material=new MeshLambertMaterial({map:homeAtlas(),vertexColors:true});
  material.onBeforeCompile=shader=>{
    // No extra fragment work. Change the silhouette, plane normals, UVs
    // and paint together before Three applies the non-uniform house scale.
    shader.vertexShader='attribute vec4 roofProfile;\nattribute float roofFace;\n'+shader.vertexShader
      .replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        float hip=roofProfile.x, ridge=roofProfile.y, eave=roofProfile.z;
        float style=roofProfile.w;
        bool metal=style<4.;
        bool endFace=roofFace>1.5;
        bool roof=roofFace>.5 && (!endFace || hip>0.);
        bool peak=position.y>.4;
        float rise=.5-eave;
        if(roof){
          if(endFace){
            objectNormal=vec3(0.,hip,normal.z*rise);
            // Keep the hipped ends clear of skylights on the iron sheet.
            float u=metal?mix(272.,504.,position.x+.5):8.+496.*(position.x+.5);
            vMapUv=vec2(u/512.,1.-(peak?8.:204.)/512.);
          }else{
            objectNormal=vec3(normal.x>0.?rise:-rise,.5-sign(normal.x)*ridge,0.);
            if(peak)vMapUv.x=mix(vMapUv.x,.5,2.*hip);
          }
          // Cool steel, lichen green, charcoal and oxide roof families.
          vec3 paint=style<2.?vec3(1.12,1.18,1.23):style<4.?vec3(.56,.81,.73):
            style<6.?vec3(.44,.53,.63):vec3(1.42,.53,.32);
          // Light galvanised sheets remain distinct from charcoal roofs at altitude.
          vColor.rgb=mix(vColor.rgb,vec3(color.r),style<2. ? .68 : .22)*paint;
        }else{
          // Keep pastel siding independent of the darker roof paint.
          vColor.rgb=mix(vColor.rgb,vec3(color.r),.47);
          if(endFace && peak)vMapUv.x+=ridge*.96;
        }
        float sheet=roof?float(!metal):mod(style,2.);
        if(normal.z<-.5 && !roof)vMapUv.x=1.-vMapUv.x;
        vMapUv.x=.5*(vMapUv.x+sheet);
      `)
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        if(peak){
          transformed.x=ridge;
          transformed.z-=sign(position.z)*hip;
        }else if(position.y>0.)transformed.y=eave;
      `);
  };
  return material;
}

/** Preserve the original unit box footprint, centre and ridge height. Faces
 * share vertices within a plane only, keeping the roof crease and eaves sharp.
 * Two gables, two walls and two slopes total 14 triangles per instance. */
export function createTasmanHomes(){
  const positions:number[]=[],uv:number[]=[],colors:number[]=[],indices:number[]=[],faces:number[]=[];
  let face=0;
  const vertex=(x:number,y:number,z:number,u:number,v:number,light:number)=>{
    positions.push(x,y,z);
    uv.push(u/512,1-v/512);
    colors.push(light,light,light);
    faces.push(face);
  };
  const eave=.26;
  for(const s of [-1,1]){
    const edge=s*.5;
    face=0;
    let i=positions.length/3;
    vertex(-edge,-.5,edge,8,504,.68);
    vertex(edge,-.5,edge,504,504,.68);
    vertex(edge,eave,edge,504,388,1.16);
    vertex(-edge,eave,edge,8,388,1.16);
    indices.push(i,i+1,i+2, i,i+2,i+3);
    // Two extra vertices at the shared seam allow a separate end normal
    // and roof texture without adding a triangle or moving the windows.
    face=2;
    i=positions.length/3;
    vertex(-edge,eave,edge,8,388,1.16);
    vertex(edge,eave,edge,504,388,1.16);
    vertex(0,.5,edge,256,352,1.05);
    indices.push(i,i+1,i+2);
    face=0;
    i=positions.length/3;
    vertex(edge,-.5,edge,8,338,.68);
    vertex(edge,-.5,-edge,504,338,.68);
    vertex(edge,eave,-edge,504,222,1.16);
    vertex(edge,eave,edge,8,222,1.16);
    indices.push(i,i+1,i+2, i,i+2,i+3);
    face=1;
    i=positions.length/3;
    vertex(edge,eave,edge,8,204,.82);
    vertex(edge,eave,-edge,504,204,.82);
    vertex(0,.5,-edge,504,8,1.06);
    vertex(0,.5,edge,8,8,1.06);
    indices.push(i,i+1,i+2, i,i+2,i+3);
  }
  const geometry=new BufferGeometry(),capacity=1800;
  geometry.setAttribute('roofFace',new Float32BufferAttribute(faces,1));
  geometry.setAttribute('roofProfile',roofProfiles(capacity));
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const homes=new InstancedMesh(geometry,homeMaterial(),capacity);
  homes.name='Motueka homes';
  return homes;
}

// Use the original 42 × 41 m district grid. A lot can contain the largest
// (20 × 22 m) home with a garden on every side. No random draws here:
// the tree and house transforms must already have been sampled.
const columns=46,rows=90,lots=columns*rows;
const east=(lot:number)=>650+(lot%columns)*42;
const south=(lot:number)=>500-Math.floor(lot/columns)*41;
function nearestLot(x:number,z:number){
  const i=Math.round((x-650)/42),j=Math.round((500-z)/41);
  return i<0 || i>=columns || j<0 || j>=rows ? -1 : j*columns+i;
}

export function siteTasmanHomes(homes:InstancedMesh,trees:InstancedMesh,
  height:(x:number,z:number)=>number|null,strip:(x:number,z:number)=>{cross:number},
  contacts:Pick<SceneryContacts,'add'>){
  const siteHeight=new Float64Array(lots),cross=new Float64Array(lots);
  const matrix=new Matrix4(),centre=new Vector3();
  // The nearest grid point is the only one within reach of any tree crown.
  for(let i=0;i<trees.count;i++){
    trees.getMatrixAt(i,matrix);
    const {x,z}=centre.setFromMatrixPosition(matrix);
    const lot=nearestLot(x,z);
    if(lot>=0 && Math.abs(east(lot)-x)<17 && Math.abs(south(lot)-z)<18)siteHeight[lot]=-1;
  }
  const offsets=[-1,1];
  for(let lot=0;lot<lots;lot++){
    const x=east(lot),z=south(lot);
    cross[lot]=Math.abs(strip(x,z).cross);
    if(siteHeight[lot]<0 || cross[lot]<180)continue;
    const h=height(x,z);
    if(h===null || h<2)continue;
    let level=true;
    for(const dx of offsets)for(const dz of offsets){
      const ground=height(x+dx*10,z+dz*11);
      if(ground===null || ground<2 || Math.abs(ground-h)>.55)level=false;
    }
    if(level)siteHeight[lot]=h;
  }

  // Reserve every suitable first choice before moving any displaced house.
  // Keep the original instance order, colour and dimensions for night lighting.
  const displaced:number[]=[];
  for(let i=0;i<homes.count;i++){
    homes.getMatrixAt(i,matrix);
    const {x,z}=centre.setFromMatrixPosition(matrix);
    const lot=nearestLot(x,z);
    if(lot>=0 && siteHeight[lot]>0)siteHeight[lot]=0;
    else displaced.push(i);
  }
  for(const i of displaced){
    homes.getMatrixAt(i,matrix);
    const {x,y,z}=centre.setFromMatrixPosition(matrix);
    // Match tasmanWindows' dark approach corridor where possible to keep
    // window choices stable on the houses that have not moved.
    const margin=450+Math.max(matrix.elements[0],matrix.elements[10]);
    const lit=y<=65 && Math.abs(strip(x,z).cross)>=margin;
    // Search neighbouring blocks first. Only the crowded centreline lots
    // need more than a couple of rings, even on the full 1,800-home grid.
    const origin=nearestLot(x,z),col=origin%columns,row=Math.floor(origin/columns);
    let best=-1,fallback=-1,cost=Infinity;
    for(let r=1;r<Math.max(rows,columns) && (r*41)**2<cost;r++){
      for(let j=Math.max(0,row-r);j<=Math.min(rows-1,row+r);j++){
        for(let k=Math.max(0,col-r);k<=Math.min(columns-1,col+r);k++){
          if(Math.abs(row-j)!==r && Math.abs(col-k)!==r)continue;
          const lot=j*columns+k;
          if(siteHeight[lot]<=0)continue;
          if(fallback<0)fallback=lot;
          if(lit!==(siteHeight[lot]+1.9<=65 && cross[lot]>=margin))continue;
          const d=(east(lot)-x)**2+(south(lot)-z)**2;
          if(d<cost){best=lot;cost=d;}
        }
      }
    }
    if(best<0)best=fallback;
    if(best<0)throw new Error('No clear Motueka house lots remain');
    matrix.setPosition(east(best),siteHeight[best]+1.9,south(best));
    homes.setMatrixAt(i,matrix);
    siteHeight[best]=0;
  }
  // Register collision envelopes once, only after their final placement.
  for(let i=0;i<homes.count;i++){
    homes.getMatrixAt(i,matrix);
    const e=matrix.elements;
    contacts.add('Building collision',centre.setFromMatrixPosition(matrix),e[0],e[5],e[10]);
  }
}
