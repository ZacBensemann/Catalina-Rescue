import * as T from 'three';
import type {alpineColor} from '../graphics/AlpineSurface.ts';

// Compute the flight chart's shaded relief and the mesh tints in one grid pass.
export function paintAlpineChart(chart:HTMLCanvasElement,grid:Float32Array,tint:typeof alpineColor,
  isUpperLake?:(grid:Float32Array,index:number)=>boolean){
  chart.width=601;chart.height=801;
  const ctx=chart.getContext('2d')!;
  const pixels=ctx.createImageData(601,801);
  const rgb=new Float32Array(grid.length*3);
  const color=new T.Color();
  for(let j=0;j<=800;j++)for(let i=0;i<=600;i++){
    const k=i+j*601,h=grid[k];
    const dx=grid[i<600?k+1:k]-grid[i?k-1:k];
    const dz=grid[j<800?k+601:k]-grid[j?k-601:k];
    const length=Math.sqrt(dx*dx+dz*dz);
    tint(color,i*80-24000,j*80-40000,h,length/160,dz/Math.max(1,length));
    color.toArray(rgb,k*3);
    const shade=T.MathUtils.clamp((dx+dz)*.34,-55,47);
    const band=Math.floor(h/200)*.1;
    const p=4*k;
    const upper=isUpperLake?.(grid,k);
    pixels.data[p]=upper?21:h<0?17:74+band*119+shade;
    pixels.data[p+1]=upper?115:h<0?85:115+band*68+shade;
    pixels.data[p+2]=upper?134:h<0?114:80+band*100+shade;
    pixels.data[p+3]=255;
  }
  ctx.putImageData(pixels,0,0);
  return rgb;
}
