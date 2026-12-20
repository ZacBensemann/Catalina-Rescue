/**
 * Correct isolated elevation spikes where the Tasman raster joins bathymetry.
 * Sample the original grid throughout, before rendering, mapping or collision
 * queries. Keep the sign of every cell so the shoreline stays in place.
 */
export function coastalHeights(source:Int16Array,width:number):Int16Array{
  if(!Number.isInteger(width) || width<1 || source.length%width!==0){
    throw new RangeError('Expected a rectangular elevation grid');
  }
  const heights=source.slice();
  for(let row=width;row<source.length-width;row+=width){
    for(let i=row+1;i<row+width-1;i++){
      const height=source[i];
      if(height<=60 || source[i-1]>30 || source[i+1]>30)continue;
      const neighbours=[
        source[i-width-1],source[i-width],source[i-width+1],
        source[i-1],source[i+1],
        source[i+width-1],source[i+width],source[i+width+1]
      ];
      // Require actual water nearby and a drop of over 60 m in *every*
      // direction. A single supporting ridge or headland vetoes the edit.
      const high=Math.max(0,...neighbours);
      if(high>30 || height-high<=60 || Math.min(...neighbours)>0)continue;
      neighbours.sort((a,b)=>a-b);
      const median=(Math.max(0,neighbours[3])+Math.max(0,neighbours[4]))*.5;
      heights[i]=Math.max(1,Math.round(median));
    }
  }
  return heights;
}
