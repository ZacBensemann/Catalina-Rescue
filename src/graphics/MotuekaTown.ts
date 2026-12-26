import {Matrix4,type InstancedMesh} from 'three';

// These are the street gaps in the 42 × 41 m district, not the house centres.
// Keep the long farm roads and TasmanActivity's vehicle routes on the same grid.
const avenues=[0,4,12,19,26,35,41,44].map(i=>671+42*i);
const lawns=['#819355eb','#82995deb','#789562ee','#a3a96ae8','#8f9a59ed','#899964e9'];
type Extent={from:number,to:number};
function include(map:Map<number,Extent>,key:number,a:number,b:number){
  const segment=map.get(key);
  if(segment){
    segment.from=Math.min(segment.from,a,b);
    segment.to=Math.max(segment.to,a,b);
  }else map.set(key,{from:Math.min(a,b),to:Math.max(a,b)});
}

/** Paint once, after duplicate and tree-blocked lots have been relocated.
 * Coordinates on the caller's sheet are 0.128 texels/m with NZMK at 512,512.
 * Leave unbuilt farms transparent and never consume the scenery RNG. */
export function paintMotuekaTown(ctx:CanvasRenderingContext2D,houses:InstancedMesh):void{
  const matrix=new Matrix4();
  const spines=[new Map<number,Extent>(),new Map<number,Extent>()];
  const streets=new Map<number,Map<number,Extent>>();
  ctx.save();
  ctx.transform(.128,0,0,.128,512,512);
  for(let i=0;i<houses.count;i++){
    houses.getMatrixAt(i,matrix);
    const e=matrix.elements,x=e[12],z=e[14],w=e[0],d=e[10];
    const col=Math.round((x-650)/42),row=Math.round((500-z)/41);
    if(col<0 || col>=46 || row<0 || row>=90)continue;
    // Opposing pairs share a street. Keep both sides of the diagonal
    // runway approach separate, even where an avenue resumes beyond it.
    const front=row%2?1:-1,lane=z+front*20.5;
    const side=x*.743145+z*.669131<0?-1:1;
    let junction=x,shortest=Infinity;
    for(const avenue of avenues){
      if((avenue*.743145+lane*.669131)*side<135)continue;
      const distance=Math.abs(avenue-x);
      if(distance<shortest){shortest=distance;junction=avenue;}
    }
    // Keep a few through streets. On the quieter blocks stop each branch
    // at its last driveway, leaving gaps for orchards between subdivisions.
    const block=Math.floor(row/2)%4===0?side:junction;
    if(!streets.has(block))streets.set(block,new Map());
    const lanes=streets.get(block)!;
    include(lanes,lane,x-13,x+13);
    include(lanes,lane,x,junction);
    include(spines[side<0?0:1],junction,lane-6,lane+6);

    // One stable garden per parcel. The hedge runs along the back fence,
    // leaving the entrance open. Scale foundations to the actual roof.
    const hash=Math.imul(1+col+row*46,0x9e3779b1);
    const seed=(hash^(hash>>>16))>>>0;
    const drive=seed&1?1:-1;
    ctx.fillStyle=lawns[(seed>>>12)%lawns.length];
    ctx.fillRect(x-20,z-front*2-18,40,36);
    ctx.fillStyle='#2c462cd9';
    ctx.fillRect(x-19,z-front*18-1,38,2);
    if(seed&8)ctx.fillRect(x-drive*17-1,z-13,2.5,26);
    ctx.fillStyle='#243826ad';
    ctx.fillRect(x-w*.5-2,z-d*.5,w+5,d+3);
    ctx.fillStyle=seed&32?'#b8aa8e':'#aea792';
    const entrance=x+drive*(w*.5+2);
    ctx.fillRect(entrance-2.3,z,4.6,front*19);
    ctx.fillRect(entrance-3,z-3,6,6);
    if(seed&4){
      // Garden beds and a little shed set back from the street.
      ctx.fillStyle=seed&64?'#6e6444':'#536944';
      ctx.fillRect(x-drive*13-2,z-front*15-2,9,4);
      ctx.fillStyle=seed&128?'#a49b81':'#5a6b60';
      ctx.fillRect(x+drive*13-3,z-front*13-2,6,5);
    }
  }
  // Batch strokes by road class. Round ends read as turning heads
  // where the last occupied parcel stops short of the next block.
  ctx.lineCap='round';
  for(const spine of [false,true]){
    ctx.beginPath();
    for(const sections of spine?spines:streets.values()){
      for(const [key,{from,to}] of sections){
        if(spine){ctx.moveTo(key,from);ctx.lineTo(key,to);}
        else{ctx.moveTo(from,key);ctx.lineTo(to,key);}
      }
    }
    ctx.strokeStyle='#b5a782';ctx.lineWidth=spine?13:10;ctx.stroke();
    ctx.strokeStyle=spine?'#50575a':'#65665f';ctx.lineWidth=spine?9:6.8;ctx.stroke();
    if(spine){
      ctx.setLineDash([7,12]);
      ctx.strokeStyle='#e5ddb38c';ctx.lineWidth=.85;ctx.stroke();
    }
  }
  ctx.restore();
}
