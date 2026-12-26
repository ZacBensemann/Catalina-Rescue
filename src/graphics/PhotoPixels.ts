import {DataUtils} from 'three';

// RGBE produces non-negative finite half floats. Decode once per code in
// this worker rather than going through a typed-array cast for every sample.
const linear=new Float32Array(65536);
for(let i=0;i<0x7c00;i++)linear[i]=DataUtils.fromHalfFloat(i);
const half=DataUtils.toHalfFloat;

function reduce(data:Uint16Array,width:number,height:number,marine:boolean){
  if(!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width<=0 || height<=0 || width%2 || height%2 || data.length!==width*height*4)
    throw new RangeError('Expected complete even-sized RGBA half-float pixels');
  const out=new Uint16Array(data.length/4);
  const stride=width*4;
  for(let row=0,j=0;row<height;row+=2){
    // Radiance -Y rows run north to south. Leave flipY to the texture upload.
    const depth=-Math.cos((row+1)*Math.PI/height);
    const blend=marine?smooth(depth/.09):0;
    const shelf=smooth(depth/.5);
    const red=blend*(.118-.088*shelf);
    const green=blend*(.56-.35*shelf);
    const blue=blend*(.74-.346*shelf);
    for(let i=row*stride;i<(row+1)*stride;i+=8,j+=4){
      let r=0,g=0,b=0;
      if(blend<1){
        const k=i+stride;
        r=(linear[data[i]]+linear[data[i+4]]+linear[data[k]]+linear[data[k+4]])*.25;
        g=(linear[data[i+1]]+linear[data[i+5]]+linear[data[k+1]]+linear[data[k+5]])*.25;
        b=(linear[data[i+2]]+linear[data[i+6]]+linear[data[k+2]]+linear[data[k+6]])*.25;
        if(marine){
          // Linear gains calibrated against the spherical mean of Noordhoek.
          // A common shoulder preserves colour through the bright solar disc.
          r*=.851;g*=1.163;b*=1.331;
          const peak=Math.max(r,g,b);
          const gain=(1-blend)*(peak>2?(2+22*(peak-2)/(20+peak))/peak:1);
          r*=gain;g*=gain;b*=gain;
        }
      }
      out[j]=half(r+red);
      out[j+1]=half(g+green);
      out[j+2]=half(b+blue);
      out[j+3]=0x3c00;
    }
  }
  return out;
}

function smooth(value:number){
  const x=Math.max(0,Math.min(1,value));
  return x*x*(3-2*x);
}

/** Turn the 4096 × 2048 capture into a 2048 × 1024 marine environment. */
export function preparePhoto(data:Uint16Array,width:number,height:number){
  return reduce(data,width,height,true);
}

/** Reduce the prepared sky once more for reflections without a second grade. */
export function downsamplePhoto(data:Uint16Array,width:number,height:number){
  return reduce(data,width,height,false);
}
