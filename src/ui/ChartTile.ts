import {reliefFor,reliefSize} from '../world/ChartTerrain.ts';
import {pacificMaps,type PacificMap} from '../world/PacificMaps.ts';

type Island=typeof pacificMaps.lagoon.islands[number];
const tiles=new WeakMap<Island,HTMLCanvasElement>();

// Paint the selected chart during mission loading, after PacificWorld has
// supplied the heights. A zoom or a turn should only composite cached tiles.
export function prepareFlightChart(map:PacificMap){
  for(const island of pacificMaps[map].islands)reliefTile(map,island);
}

// Keep each chart's contour interval constant across its islands. A coral
// cay needs much closer intervals than the alpine maps to show its ridges.
const intervals:Record<PacificMap,number>={
  coral:5,lagoon:20,spires:40,reach:75,fjord:150,rift:150
};
const bands=[0x809c69,0x648856,0x4d7957,0x416750,0x626d50,0x877b5e,
  0xa09171,0xb5ac92,0xc5c4b2,0xd4deda,0xe3eee9];

/** North-up flight chart over 2.2 island radii. Draw open water transparent
 * so that a neighbouring tile's headland can show through the corners. */
export function reliefTile(map:PacificMap,island:Island):HTMLCanvasElement{
  const cached=tiles.get(island);
  if(cached)return cached;
  const n=reliefSize,grid=reliefFor(map,island);
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=n;
  const ctx=canvas.getContext('2d')!,image=ctx.createImageData(n,n);
  paintRelief(image.data,grid,island.r,map);
  ctx.putImageData(image,0,0);
  tiles.set(island,canvas);
  return canvas;
}

export function paintRelief(pixels:Uint8ClampedArray,grid:Float32Array,radius:number,map:PacificMap){
  const n=reliefSize,step=radius*2.2/n,interval=intervals[map];
  const sample=(x:number,y:number)=>x<0||y<0||x>=n||y>=n?0:Math.max(0,grid[y*n+x]);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x,h=grid[i];
    const north=sample(x,y-1),south=sample(x,y+1),west=sample(x-1,y),east=sample(x+1,y);
    let color:number,light=0,alpha=255;
    if(h<=0){
      // Bright surf, then a translucent shallow shelf. Never wrap the last
      // column onto the next row or turn narrow channels into solid ground.
      if(north+south+west+east>0){
        color=0x56b3b1;
        alpha=216;
      }else if(sample(x+1,y+1)+sample(x-1,y-1)+sample(x-1,y+1)+sample(x+1,y-1)>0){
        color=0x359697;
        alpha=186;
      }else if(sample(x-2,y)+sample(x+2,y)+sample(x,y-2)+sample(x,y+2)>0){
        color=0x247d8b;
        alpha=150;
      }else continue;
    }else{
      // Northwest illumination. Normalize the slope by horizontal metres so
      // a cliff on a small map reads the same as one on a large island.
      const dx=east-west,dz=south-north;
      const gradient=Math.sqrt(dx*dx+dz*dz);
      light=41*(dx+dz)/(step*1.8+gradient);
      const level=h/interval;
      if(level<.19 || (!north || !south || !west || !east) && level<.65){
        color=0xe0c58c;
        light*=.42;
      }else{
        color=bands[Math.min(bands.length-1,Math.floor(level))];
        // A thin, slope-aware ink line at each elevation step. Avoid broad
        // patches of ink across plateaux or a solid shadow on steep faces.
        const nearest=Math.round(level);
        if(nearest>0 && gradient>0){
          const width=Math.min(.25,gradient*.42/interval);
          light-=(nearest%2?22:33)*Math.max(0,1-Math.abs(level-nearest)/width);
        }
      }
    }
    pixels[4*i]=(color>>16)+light;
    pixels[4*i+1]=((color>>8)&255)+light;
    pixels[4*i+2]=(color&255)+light;
    pixels[4*i+3]=alpha;
  }
}
