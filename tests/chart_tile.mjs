import test from 'node:test';
import assert from 'node:assert/strict';
import {paintRelief,reliefTile} from '../src/ui/ChartTile.ts';
import {reliefFor,reliefSize as n} from '../src/world/ChartTerrain.ts';
import {pacificMaps} from '../src/world/PacificMaps.ts';

// Capture the actual RGBA buffer without asking a browser to rasterize it.
test.before(()=>{
  globalThis.document={createElement(name){
    assert.equal(name,'canvas');
    const canvas={getContext:()=>({
      createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),
      putImageData(image,x,y){
        assert.equal(x,0);
        assert.equal(y,0);
        canvas.pixels=image.data;
      }
    })};
    return canvas;
  }};
});
test.after(()=>delete globalThis.document);

test('all island tiles preserve the sampled coastline, open water and cached pixels',()=>{
  for(const [map,region] of Object.entries(pacificMaps)){
    for(const island of region.islands){
      const tile=reliefTile(map,island);
      assert.equal(tile.width,n);
      assert.equal(tile.height,n);
      assert.equal(reliefTile(map,island),tile);
      const grid=reliefFor(map,island);
      let water=0,land=0,surf=0;
      for(let i=0;i<grid.length;i++){
        const a=tile.pixels[i*4+3];
        assert.equal(a===255,grid[i]>0);
        if(!a)water++;
        else if(a===255)land++;
        else surf++;
      }
      assert.ok(land && surf && water,map);
    }
    const island=region.islands[0],original=reliefTile(map,island);
    const repeated=reliefTile(map,{...island});
    assert.notEqual(original,repeated);
    assert.deepEqual(original.pixels,repeated.pixels);
  }
});

function synthetic(fill){
  const grid=new Float32Array(n*n);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++)grid[y*n+x]=fill(x,y);
  const pixels=new Uint8ClampedArray(n*n*4);
  paintRelief(pixels,grid,165,'lagoon');
  return (x,y)=>Array.from(pixels.slice((y*n+x)*4,(y*n+x)*4+4));
}

test('shelf fades out within two pixels without wrapping between rows',()=>{
  const pixel=synthetic((x,y)=>x===n-1 && y===4?1:0);
  assert.ok(pixel(n-1,4)[0]>pixel(n-1,4)[1]); // sand
  assert.ok(pixel(n-2,4)[3]>pixel(n-3,4)[3] && pixel(n-3,4)[3]>0);
  assert.equal(pixel(n-4,4)[3],0);
  assert.equal(pixel(0,5)[3],0);
});

test('northwest-facing slopes receive light and even contours darken the slope locally',()=>{
  const slope=synthetic((x,y)=>55-Math.abs(x-42)-Math.abs(y-42));
  assert.ok(slope(40,40)[1]>slope(44,44)[1]);
  const contour=synthetic(x=>x*2);
  assert.ok(contour(20,40)[1]<contour(21,40)[1]);
  const flat=synthetic(()=>40);
  assert.ok(flat(20,40)[1]>contour(20,40)[1]);
});
