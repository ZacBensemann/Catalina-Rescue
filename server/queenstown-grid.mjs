// The relay, flight collision and rendering share a lake-relative 80 m DEM.
export const queenstownCourse=-78*Math.PI/180;
const c=Math.cos(queenstownCourse),s=Math.sin(queenstownCourse);

export function queenstownStrip(x,z){
  const cross=x*c-z*s,along=-x*s-z*c;
  return {cross,along,sealed:Math.abs(cross)<=22.5 && Math.abs(along)<=945.5,grass:false};
}

// Level the runway and apron only. Smooth their transition to the original
// land surface outside the airfield, extending the runway embankment over coarse shoreline samples.
export function queenstownGrid(raw){
  if(raw.length!==601*801)throw Error('Invalid Queenstown elevation grid');
  const grid=new Float32Array(raw);
  for(let j=-12;j<=12;j++)for(let i=-18;i<=18;i++){
    const k=(j+500)*601+300+i;
    const {cross,along}=queenstownStrip(i*80,j*80);
    const t=Math.max(0,Math.min(1,Math.max(Math.abs(cross)-345,Math.abs(along)-1080)/240));
    grid[k]=47+(grid[k]-47)*t*t*(3-2*t);
  }
  return grid;
}

// Match the two triangles of the near mesh, including their shared diagonal.
export function queenstownHeight(grid,x,z){
  const u=(x+24000)/80,v=(z+40000)/80;
  if(!(u>=0 && u<600 && v>=0 && v<800))return null;
  const k=Math.floor(u)+601*Math.floor(v),a=u%1,b=v%1;
  const h=a+b<=1?grid[k]*(1-a-b)+grid[k+1]*a+grid[k+601]*b:
    grid[k+602]*(a+b-1)+grid[k+601]*(1-a)+grid[k+1]*(1-b);
  return h>0?h:null;
}
