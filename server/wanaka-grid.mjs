// Shared 80 m height grid for flight dynamics, combat and rendering.
export const wanakaCourse=-140.2*Math.PI/180;
const c=Math.cos(wanakaCourse),s=Math.sin(wanakaCourse);
const upperLake=new WeakMap();

export function wanakaStrip(x,z){
  const cross=x*c-z*s,along=-x*s-z*c;
  return {cross,along,sealed:Math.abs(cross)<=15 && Math.abs(along)<=600,
    grass:Math.abs(cross+47)<=15 && Math.abs(along)<=460};
}

export function wanakaGrid(raw){
  if(raw.length!==601*801)throw Error('Invalid Wānaka elevation grid');
  const grid=new Float32Array(raw);
  // 61 m is also a valid dry elevation. Keep the original lake membership
  // so neither rendering nor physics floods unrelated valleys.
  const mask=new Uint8Array(raw.length);
  for(let k=0;k<raw.length;k++)if(raw[k]===-65){
    mask[k]=1;
    grid[k]=61;
  }
  upperLake.set(grid,mask);
  // Include a full interpolation cell around the strip and hangar apron.
  for(let j=-15;j<=15;j++)for(let i=-15;i<=15;i++){
    const k=(j+500)*601+300+i;
    const {cross,along}=wanakaStrip(i*80,j*80);
    const runway=Math.max(Math.abs(cross)-75,Math.abs(along)-630);
    const apron=Math.max(Math.abs(cross-150)-100,Math.abs(along)-390);
    const t=Math.max(0,Math.min(1,(Math.min(runway,apron)-115)/220));
    grid[k]=71+(grid[k]-71)*t*t*(3-2*t);
  }
  return grid;
}

export function hasHaweaVertex(grid,index){
  return upperLake.get(grid)?.[index]===1;
}

// Use precisely the near terrain mesh's triangle diagonal. A submerged
// triangle is identified by the original lake mask, not the nearest pixel.
function surface(grid,x,z){
  const u=(x+24000)/80,v=(z+40000)/80;
  if(!(u>=0 && u<600 && v>=0 && v<800))return 0;
  const k=Math.floor(u)+601*Math.floor(v),a=u%1,b=v%1;
  const first=a+b<=1;
  const h=first?grid[k]*(1-a-b)+grid[k+1]*a+grid[k+601]*b:
    grid[k+602]*(a+b-1)+grid[k+601]*(1-a)+grid[k+1]*(1-b);
  if(h>65)return h;
  const mask=upperLake.get(grid);
  if(mask && (mask[k+1] || mask[k+601] || mask[first?k:k+602]))return -65;
  return Math.max(0,h);
}

export function wanakaHeight(grid,x,z){
  const h=surface(grid,x,z);
  return h>0?h:null;
}

export function haweaLevel(grid,x,z){
  return surface(grid,x,z)===-65?65:0;
}

// The combat floor includes the raised water plane. The lower lake stays
// open water, as it does on other maps.
export function wanakaFloor(grid,x,z){
  const h=surface(grid,x,z);
  return h===-65?65:h>0?h:null;
}
