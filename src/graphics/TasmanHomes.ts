import {BufferGeometry,CanvasTexture,Float32BufferAttribute,InstancedMesh,Matrix4,
  MeshLambertMaterial,SRGBColorSpace,Vector3} from 'three';
import type {SceneryContacts} from '../world/SceneryContacts';

// The roof, long elevation and gable share one mipmapped sheet. Paint the
// narrow details here so a distant row of houses doesn't need extra geometry.
function homeAtlas(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const c=canvas.getContext('2d')!;
  const rect=(colour:string,x:number,y:number,w:number,h:number)=>{
    c.fillStyle=colour;
    c.fillRect(x,y,w,h);
  };
  // Painted corrugated iron. Run the ribs down the slope and pick out the
  // cap, gutter and overlapping sheets with paired highlight/shadow lines.
  rect('#b9bfc1',0,0,512,214);
  for(let x=0;x<512;x+=8){
    rect('#253b4b30',x,0,2,214);
    rect('#ffffff48',x+2,0,2,214);
  }
  for(let x=8;x<504;x+=62){
    rect('#32444b26',x,8,2,196);
    rect('#ffffff14',x+2,8,30,196);
    for(let y=23;y<198;y+=57)rect('#3b434886',x+1,y,2,2);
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
    for(let i=1;i<3;i++)rect('#e9e5d7',x+w*i/3-2,y,4,h);
    rect('#fdf8e4',x-6,y+h+1,w+12,4);
  }
  for(const gable of [false,true]){
    const top=gable?352:222, height=gable?152:116;
    // Night panes use the unchanged unit wall at ±.5. Leave a broad run
    // of glazing around local Y=0, clear of the entrance and foundations.
    const eave=top+(gable?36:0);
    rect('#eeeade',0,top-8,512,height+16);
    for(let y=top;y<top+height;y+=7){
      rect('#38342336',0,y,512,1);
      rect('#ffffff94',0,y+1,512,1);
    }
    rect('#777b72',0,eave+94,512,30);
    rect('#494d46',0,eave+94,512,3);
    for(const x of [9,495])rect('#ffffed',x,eave,8,94);
    windowBay(98,eave+17,108,40);
    windowBay(244,eave+17,108,40);
    if(gable){
      rect('#424d4b',391,eave+12,64,82);
      rect('#647573',396,eave+17,54,77);
      rect('#233e49',402,eave+22,42,28);
      rect('#dfcb94',440,eave+58,5,5);
      rect('#e3dcc6',381,eave+9,84,7);
      for(let i=0;i<3;i++)rect('#636960',236,top+13+i*5,40,3);
    }else windowBay(391,eave+17,70,40);
    // Bake the shadow under the fascia, including the two pitched ends.
    for(let x=8;x<504;x++){
      const y=gable ? top+36*Math.abs(x-256)/248 : top;
      rect('#3b4547',x,y,1,5);
      rect('#171e2290',x,y+5,1,5);
      rect('#171e2236',x,y+10,1,5);
    }
  }
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;
  map.anisotropy=2;
  return map;
}

/** Preserve the original unit box footprint, centre and ridge height. Faces
 * share vertices within a plane only, keeping the roof crease and eaves sharp.
 * Two gables, two walls and two slopes total 14 triangles per instance. */
export function createTasmanHomes(){
  const positions:number[]=[],uv:number[]=[],colors:number[]=[],indices:number[]=[];
  const vertex=(x:number,y:number,z:number,u:number,v:number,light:number)=>{
    positions.push(x,y,z);
    uv.push(u/512,1-v/512);
    colors.push(light,light,light);
  };
  const eave=.26;
  for(const s of [-1,1]){
    const edge=s*.5;
    let i=positions.length/3;
    vertex(-edge,-.5,edge,8,504,.68);
    vertex(edge,-.5,edge,504,504,.68);
    vertex(edge,eave,edge,504,388,1.16);
    vertex(-edge,eave,edge,8,388,1.16);
    vertex(0,.5,edge,256,352,1.05);
    indices.push(i,i+1,i+2, i,i+2,i+3, i+3,i+2,i+4);
    i=positions.length/3;
    vertex(edge,-.5,edge,8,338,.68);
    vertex(edge,-.5,-edge,504,338,.68);
    vertex(edge,eave,-edge,504,222,1.16);
    vertex(edge,eave,edge,8,222,1.16);
    indices.push(i,i+1,i+2, i,i+2,i+3);
    i=positions.length/3;
    vertex(edge,eave,edge,8,204,.82);
    vertex(edge,eave,-edge,504,204,.82);
    vertex(0,.5,-edge,504,8,1.06);
    vertex(0,.5,edge,8,8,1.06);
    indices.push(i,i+1,i+2, i,i+2,i+3);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const homes=new InstancedMesh(geometry,new MeshLambertMaterial({map:homeAtlas(),vertexColors:true}),1800);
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
