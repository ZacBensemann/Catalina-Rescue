import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, DataTexture, Float32BufferAttribute, InstancedMesh,
  LinearFilter, LinearMipmapLinearFilter, Matrix4, MeshLambertMaterial, SRGBColorSpace, type Scene
} from 'three';

type Height=(x:number,z:number)=>number|null;
type Lot=[x:number,y:number,z:number,w:number,h:number,d:number,yaw:number,tint:number];
type Point=[number,number];

// Metres in the same east/south frame as the lodges. The texture spans
// [-8000,2240] by [-2560,2560]; the transparent gutters leave the alpine
// shader's rock and pasture visible outside built-up areas.
function streetAtlas(height:Height,detailed:boolean){
  const canvas=document.createElement('canvas');
  canvas.width=detailed?2048:1024;
  canvas.height=canvas.width/2;
  const ctx=canvas.getContext('2d')!;
  const scale=canvas.width/10240;
  ctx.setTransform(scale,0,0,scale,8000*scale,2560*scale);
  ctx.lineJoin=ctx.lineCap='round';
  const streets=new Path2D(),links=new Path2D();
  const trunk:Point[]=[];
  function road(points:Point[],main=false){
    const path=main?links:streets;
    let ink=false;
    for(let i=1;i<points.length;i++){
      const [x,z]=points[i-1],dx=points[i][0]-x,dz=points[i][1]-z;
      const steps=Math.max(1,Math.ceil(Math.hypot(dx,dz)/6));
      for(let j=0;j<=steps;j++){
        const a=x+dx*j/steps,b=z+dz*j/steps;
        // Include both shoulders and the round caps. A road ends at the
        // shoreline, even where an inlet cuts into the last row of plots.
        const r=main?12:9;
        if(height(a,b)===null || height(a-r,b-r)===null || height(a+r,b-r)===null ||
           height(a-r,b+r)===null || height(a+r,b+r)===null ||
           (Math.abs(a)<1210&&Math.abs(b)<510)){ink=false;continue;}
        if(ink)path.lineTo(a,b);
        else path.moveTo(a,b);
        if(main)trunk.push([a,b]);
        ink=true;
      }
    }
  }
  // Follow the north shore around the Queenstown Gardens peninsula, with
  // an independent road along the opposite shore at Kelvin Heights.
  road([[-7320,1910],[-7140,1760],[-6830,1530],[-6480,1340],[-6440,1180],
    [-6200,1160],[-6060,1120],[-5830,1360],[-5690,1530],[-5310,1630],
    [-5100,1600],[-4800,1500],[-4500,1390],[-4280,1190],[-3940,820],
    [-3700,680],[-3430,560],[-3180,342],[-2900,183],[-2670,22],
    [-2420,-97],[-2170,-214],[-1940,-304],[-1650,-469],[-1410,-535],
    [-1160,-561],[-850,-614],[-430,-722],[190,-820]],true);
  road([[-3420,1860],[-3160,1670],[-2810,1470],[-2450,1160],[-2250,1010],
    [-2080,881],[-1840,815],[-1550,833],[-1210,863],[-830,850],[-526,735]],true);
  road([[-1950,-302],[-1940,-282]]);
  road([[-7140,1760],[-7134,1800]]);
  const shore=new Map<number,Point[]>();
  for(const point of trunk){
    const i=Math.floor(point[0]/40);
    const cell=shore.get(i);
    if(cell)cell.push(point);
    else shore.set(i,[point]);
  }
  function reserved(x:number,z:number){
    // Keep arterial corridors out of the building footprints. All the
    // affected houses are smaller than a lodge in the town centre.
    for(let i=Math.floor((x-17)/40);i<=Math.floor((x+17)/40);i++){
      if(shore.get(i)?.some(([a,b])=>Math.abs(a-x)<17&&Math.abs(b-z)<17))return true;
    }
    return false;
  }
  const upperTown:Point[]=[];
  const gardens=['#668453d9','#a0a363dd','#587a50df','#869654e6','#b3ac79e0'];
  function block(lots:Lot[],cx:number,cz:number,nx:number,nz:number,yaw:number,pitch:number,urban:boolean){
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const world=(u:number,v:number):Point=>[cx+c*u+s*v,cz-s*u+c*v];
    const u0=-(nx-1)*pitch*.5,v0=-(nz-1)*pitch*.5;
    const rows=new Map<number,[number,number]>(),columns=new Map<number,[number,number]>();
    function extend(lines:Map<number,[number,number]>,k:number,d:number){
      const bounds=lines.get(k);
      if(!bounds)lines.set(k,[d,d]);
      else{bounds[0]=Math.min(bounds[0],d);bounds[1]=Math.max(bounds[1],d);}
    }
    ctx.save();
    ctx.translate(cx,cz);
    ctx.rotate(-yaw);
    for(const [x,,z,w,h,d] of lots){
      const u=(x-cx)*c-(z-cz)*s,v=(x-cx)*s+(z-cz)*c;
      const j=Math.round((v-v0)/pitch),pair=j-j%2;
      const street=v0+(pair+.5)*pitch-1.5*(pair%3+(pair+1)%3);
      extend(rows,street,u);
      const hash=Math.abs(Math.round(u*73+v*19));
      const left=hash%2?-1:1;
      ctx.fillStyle=gardens[hash%gardens.length];
      ctx.fillRect(u-pitch*.44,v-pitch*.44,pitch*.88,pitch*.88);
      ctx.fillStyle='#324934c9';
      ctx.fillRect(u+(pitch*.42-2)*left-1,v-pitch*.4,2.5,pitch*.8);
      ctx.fillStyle=hash%3?'#c4b799':'#8a8677';
      ctx.fillRect(u+left*w*.3-2.5,v,5,street-v);
      ctx.fillStyle='#12252488';
      ctx.fillRect(u-w*.54-h*.27,v-d*.54+h*.32,w*1.08,d*1.08);
      ctx.fillStyle='#1d292aad';
      ctx.fillRect(u-w*.55,v-d*.55,w*1.1,d*1.1);
    }
    ctx.restore();
    // Separate blocks of five houses with a wider cross street. Run each
    // terrace to at least one junction, even on sparsely populated slopes.
    for(const [street,[lo,hi]] of rows){
      const first=Math.max(0,Math.floor(((lo-u0)/pitch+.5)/5));
      const last=Math.min(Math.ceil(nx/5),Math.ceil(((hi-u0)/pitch+.5)/5));
      const cross=(k:number)=>u0+(5*k-.5)*pitch-4;
      for(let k=first;k<=last;k++)extend(columns,cross(k),street);
      road([world(cross(first),street),world(cross(last),street)]);
    }
    const access:Point[]=[];
    for(const [street,[lo,hi]] of columns){
      if(hi>lo)road([world(street,lo),world(street,hi)]);
      const p=world(street,cz>900?lo:hi);
      if(urban)upperTown.push(world(street,lo));
      const gorge=cx< -5500 && !urban;
      if(access.some(a=>Math.abs(a[0]-p[0])<350))continue;
      let best=gorge?180**2:410**2,join:Point|undefined;
      for(const q of gorge?upperTown:trunk){
        const d=(q[0]-p[0])**2+(q[1]-p[1])**2;
        if(d<best){join=q;best=d;}
      }
      if(join){
        // Continue down the existing street first to clear the final lot.
        const step=Math.min(Math.sqrt(best)*.5,urban?56:24)*(cz>900?-1:1);
        road([p,[p[0]+s*step,p[1]+c*step],join]);
        access.push(p);
      }
    }
  }
  function finish(trees:Map<number,number[]>){
    for(const [path,w] of [[streets,6.5],[links,10]] as const){
      ctx.lineWidth=w+4;
      ctx.strokeStyle='#cebfa3eb';
      ctx.stroke(path);
      ctx.lineWidth=w;
      ctx.strokeStyle=path===streets?'#626467':'#4a5054';
      ctx.stroke(path);
    }
    ctx.strokeStyle='#f5e2b5ce';
    ctx.lineWidth=1.3;
    ctx.setLineDash([12,10]);
    ctx.stroke(links);
    ctx.fillStyle='#11261e80';
    for(const cell of trees.values())for(let k=0;k<cell.length;k+=2){
      ctx.beginPath();
      ctx.ellipse(cell[k]-3,cell[k+1]+4,4,9,.65,0,Math.PI*2);
      ctx.fill();
    }
    const map=new CanvasTexture(canvas);
    map.colorSpace=SRGBColorSpace;
    return map;
  }
  return {block,finish,reserved};
}

// One small mipmapped sheet shared by the lake houses and alpine lodges.
// Lower half: stone footings, siding, inset glazing. Upper half: standing seams.
function cladding(){
  const pixels=new Uint8Array(128*128*4);
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    const pane=(x+4)%32;
    const glass=pane>6 && pane<29 && pane!==17 && y>26 && y<52;
    const light=y<17?116:230-(y%5===0?25:0)-(y>56?55:0);
    const roof=117+(x%7===1?28:x%7===0?-32:0)-(y%22===0?10:0);
    const c=y>63?roof:light;
    const i=(y*128+x)*4;
    const skylight=x>72&&x<103&&y>81&&y<108;
    if(skylight){
      const trim=x<76||x>99||x===87||y<85||y>104;
      pixels[i]=trim?181:53;pixels[i+1]=trim?192:81;pixels[i+2]=trim?194:104;
    }else if(glass){
      pixels[i]=y>40?103:51;pixels[i+1]=y>40?140:76;pixels[i+2]=y>40?158:92;
    }else{
      pixels[i]=c;pixels[i+1]=c+(y>63?9:0);pixels[i+2]=c+(y>63?16:0);
    }
    pixels[i+3]=255;
  }
  const map=new DataTexture(pixels,128,128);
  map.colorSpace=SRGBColorSpace;
  map.generateMipmaps=true;
  map.minFilter=LinearMipmapLinearFilter;
  map.magFilter=LinearFilter;
  map.needsUpdate=true;
  return new MeshLambertMaterial({map});
}

function lodge(){
  const p:number[]=[],uv:number[]=[],index:number[]=[];
  for(const s of [-1,1]){
    const x=s*.5,z=s*.5,k=p.length/3;
    p.push(-x,0,z, x,0,z, x,.7,z, -x,.7,z,
      x,0,z, x,0,-z, x,.7,-z, x,.7,z, x,1,0,
      -x*1.09,.68,z*1.09, x*1.09,.68,z*1.09, x*1.09,1,0, -x*1.09,1,0);
    uv.push(0,.02,1,.02,1,.48,0,.48,
      0,.02,1,.02,1,.42,0,.42,.5,.48,
      0,.53,1,.53,1,.98,0,.98);
    for(const i of [0,1,2,0,2,3,4,5,6,4,6,7,7,6,8,9,10,11,9,11,12])index.push(k+i);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(p,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

export function createQueenstownDistrict(scene:Scene,height:Height,detailed:boolean):CanvasTexture{
  const atlas=streetAtlas(height,detailed);
  let seed=314211;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const homes=lodge(),siding=cladding(),cube=new BoxGeometry(),dock=new MeshLambertMaterial();
  const matrix=new Matrix4(),colour=new Color();
  function batch(name:string,lots:Lot[],houses:boolean){
    if(!lots.length)return;
    const mesh=new InstancedMesh(houses?homes:cube,houses?siding:dock,lots.length);
    mesh.name=name;
    lots.forEach(([x,y,z,w,h,d,yaw,tint],i)=>{
      matrix.makeRotationY(yaw);
      matrix.elements[0]*=w;matrix.elements[2]*=w;matrix.elements[5]=h;
      matrix.elements[8]*=d;matrix.elements[10]*=d;
      mesh.setMatrixAt(i,matrix.setPosition(x,y,z));
      mesh.setColorAt(i,colour.setHex(tint));
    });
    scene.add(mesh);
  }

  const palette=[0xffedce,0xaaa7a3,0xfffdfa,0xaac0bf,0xb88e77,0xe8dbc2,0xd4dce2,0x75818d];
  // Index only trees near town. The widest lodge and its eaves fit in a
  // 17 m radius, so each site needs at most nine adjacent 32 m cells.
  const trees=new Map<number,number[]>();
  for(const name of ['Queenstown · Pines','Queenstown · Beech and poplars']){
    const tree=scene.getObjectByName(name);
    if(!(tree instanceof InstancedMesh))continue;
    for(let i=0;i<tree.count;i++){
      tree.getMatrixAt(i,matrix);
      const x=matrix.elements[12],z=matrix.elements[14];
      if(x< -7400||x>400||Math.abs(z)>1900)continue;
      const key=Math.floor(x/32)+Math.floor(z/32)*512;
      const cell=trees.get(key);
      if(cell)cell.push(x,z);
      else trees.set(key,[x,z]);
    }
  }
  function wooded(x:number,z:number,w:number,d:number,c:number,s:number){
    for(let i=Math.floor((x-20)/32);i<=Math.floor((x+20)/32);i++){
      for(let j=Math.floor((z-20)/32);j<=Math.floor((z+20)/32);j++){
        const cell=trees.get(i+j*512);
        if(!cell)continue;
        for(let k=0;k<cell.length;k+=2){
          const dx=cell[k]-x,dz=cell[k+1]-z;
          if(Math.abs(dx*c-dz*s)<w*.55+2 && Math.abs(dx*s+dz*c)<d*.55+2)return true;
        }
      }
    }
    return false;
  }
  // Keep the 078° runway and its approaches clear, including building corners.
  const clear=(x:number,z:number)=>(Math.abs(x)>1225 || Math.abs(z)>525) &&
    Math.abs(.207912*x+.978148*z)>222;
  function district(name:string,cx:number,cz:number,nx:number,nz:number,yaw:number,urban=false){
    const lots:Lot[]=[];
    const c=Math.cos(yaw),s=Math.sin(yaw);
    const pitch=urban?31:26;
    for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){
      const u=(i-(nx-1)*.5)*pitch+(i%5)*-2;
      const v=(j-(nz-1)*.5)*pitch+(j%3)*-3;
      const x=cx+c*u+s*v,z=cz-s*u+c*v;
      const fringe=(u/(pitch*nx))**2+(v/(pitch*nz))**2;
      if(!clear(x,z)||random()>(detailed ? .98 : .68)-fringe*.99)continue;
      const y=height(x,z);
      if(y===null||y<2||y>128)continue;
      const w=(urban?17:11)+random()*6,d=(urban?13:9)+random()*5;
      let low=y,high=y;
      for(const a of [-w*.55,w*.55])for(const b of [-d*.55,d*.55]){
        const h=height(x+a*c+b*s,z-a*s+b*c)??-1;
        low=Math.min(low,h);high=Math.max(high,h);
      }
      if(low<1 || high-low>4.4)continue;
      const rise=(urban?10:6)+random()*(urban?7:4);
      const tint=palette[Math.floor(random()*palette.length)];
      if(!wooded(x,z,w,d,c,s)&&!atlas.reserved(x,z))lots.push([x,low-.65,z,w,rise+high-low,d,yaw,tint]);
    }
    batch(name,lots,true);
    atlas.block(lots,cx,cz,nx,nz,yaw,pitch,urban);
  }
  district('Queenstown Bay',-6160,818,27,20,.23,true);
  district('Gorge Road',-6090,22,14,32,.18);
  district('Frankton',-655,-896,44,26,.25);
  district('Frankton Arm',-2010,-523,45,21,.35);
  district('Kelvin Heights',-1760,1110,45,17,.04);
  district('Lakeside lodges',-3690,130,69,20,.35);

  // Trace the actual north shore rather than planting a dock on a reference
  // coordinate. Require open water across the full width of the moorings.
  function wharf(name:string,cx:number,cz:number,steamer:boolean){
    for(let n=0;n<25;n++){
      const x=cx+Math.ceil(n/2)*(n%2?14:-14);
      for(let z=cz-180;z<=cz+180;z+=4){
        if(!clear(x,z)||!clear(x,z+90)||height(x,z)!==null)continue;
        const bank=height(x,z-6);
        if(bank===null || bank>4)continue;
        let wet=true;
        for(let i=-30;i<=30;i+=10)for(let j=14;j<=90;j+=8){
          if(height(x+i,z+j)!==null || !clear(x+i,z+j))wet=false;
        }
        if(!wet)continue;
        const pieces:Lot[]=[];
        function part(a:number,y:number,b:number,w:number,h:number,d:number,tint:number){
          pieces.push([x+a,y,z+b,w,h,d,0,tint]);
        }
        const timber=0x99785c,white=0xf5f1df,navy=0x213849;
        part(0,1.3,31,5,.8,84,timber);
        part(0,1.25,71,48,.7,4,0xbfa180);
        for(let b=4;b<76;b+=10)for(const a of [-2.4,2.4])part(a,.85,b,.6,3,.6,0x433a32);
        for(const a of [-20,-10,10,20])part(a,.75,71,.8,3.5,.8,0x433a32);
        if(steamer){
          part(-8,.45,42,8,2.2,43,navy);
          part(-8,2.5,42,7,2.3,36,white);
          part(-8,3.8,42,8,.5,38,0xbc8d65);
          part(-8,4.8,47,5,2,12,white);
          part(-8,7,39,2.4,7,2.4,0xbc4431);
          part(-8,10.5,39,2.5,1.2,2.5,navy);
          part(-8,6,58,.34,12,.34,0x664026);
          for(let b=27;b<=57;b+=3)part(-8,2.8,b,7.15,.9,1.8,navy);
        }
        for(const side of steamer?[1]:[-1,1]){
          for(let b=25;b<68;b+=15){
            part(side*14,1,b,23,.65,2,timber);
            for(const a of detailed?[7,14,21]:[9,19]){
              part(side*a,.4,b-6,3.8,1.6,9,random()<.75?white:navy);
              part(side*a,1.65,b-5,3,1.5,4,0xd8e2e1);
              part(side*a,2,b-5,3.05,.55,4.05,0x455e68);
              if(random()<.63)part(side*a,6,b-7,.19,11,.19,white);
            }
          }
        }
        batch(name,pieces,false);
        return;
      }
    }
  }
  wharf('Queenstown steam pier',-7190,1810,true);
  wharf('Frankton marina',-1940,-216,false);
  return atlas.finish(trees);
}
