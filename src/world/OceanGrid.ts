// Retain every outer row where the grid is stretched towards the horizon.
// Inside the interaction area, adjacent rows are only 1.25 m apart. At
// altitude a less dense grid captures the same swell without a second mesh.
export const oceanSegments=384;
const mid=oceanSegments/2;
const width=oceanSegments+1;
export function oceanLevel(previous:number,altitude:number){
  if(!Number.isFinite(altitude))return 0;
  if(altitude>=(previous===2?550:650))return 2;
  return altitude>=(previous===0?240:180)?1:0;
}

function rows(step:number){
  const cells:number[]=[];
  for(let i=0;i<=oceanSegments;i++){
    if(Math.abs(i-mid)>=108 || i%step===0)cells.push(i);
  }
  return cells;
}

const levels=[1,2,3].map(rows);
let length=0;
export const oceanRanges=levels.map(axis=>{
  const start=length,count=6*(axis.length-1)**2;
  length+=count;
  return {start,count};
});

// All sorties share this immutable CPU buffer. Draw-range changes never
// upload indices or rebuild geometry while a pilot climbs or descends.
export const oceanIndices=new Uint32Array(length);
for(const [index,axis] of levels.entries()){
  let n=oceanRanges[index].start;
  for(let z=1;z<axis.length;z++){
    const top=axis[z-1]*width,bottom=axis[z]*width;
    for(let x=1;x<axis.length;x++){
      const a=top+axis[x-1],b=bottom+axis[x-1],c=bottom+axis[x],d=top+axis[x];
      oceanIndices[n++]=a;oceanIndices[n++]=b;oceanIndices[n++]=d;
      oceanIndices[n++]=b;oceanIndices[n++]=c;oceanIndices[n++]=d;
    }
  }
}
