type Pen=CanvasRenderingContext2D;

const orchard=['#526949','#678053','#626e47','#496344'];
const pasture=['#8c9260','#a79970','#73885c','#977453','#a4a874','#809562','#b09d70','#826851'];

function sequence(initial:number){
  let seed=initial;
  return ()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
}

// Small transparent stamps keep dappled crowns, furrows and soil variation
// out of the terrain shader. One logical unit on the farm sheet is 7.8125 m.
function stamp(size:number){
  const tile=document.createElement('canvas');
  tile.width=tile.height=size;
  return tile.getContext('2d')!;
}

function orchardRows(across:boolean,detail:()=>number){
  const p=stamp(128);
  if(across)p.transform(0,1,1,0,0,0);
  for(let x=0;x<128;x+=4){
    p.fillStyle='#c9bd824f';
    p.fillRect(x,0,1.2,128);
    p.fillStyle='#132f23aa';
    p.fillRect(x+1.6,0,2.4,128);
    for(let y=detail()*2-2;y<128;y+=2.5){
      if(detail()<.04)continue;
      p.fillStyle=detail()<.5?'#80994ec9':'#668347df';
      p.fillRect(x+.9,y,1.6+detail()*.8,2.2);
      p.fillStyle='#c9c67874';
      p.fillRect(x+1,y,.8,1.5);
    }
  }
  return p.canvas;
}

function mottling(pen:Pen,detail:()=>number){
  const p=stamp(256);
  const pixels=p.createImageData(256,256);
  for(let i=0;i<pixels.data.length;i+=4){
    const warm=detail()<.5;
    pixels.data[i]=warm?211:32;
    pixels.data[i+1]=warm?195:59;
    pixels.data[i+2]=warm?122:36;
    pixels.data[i+3]=detail()*28;
  }
  p.putImageData(pixels,0,0);
  // Broader, softer patches show through where the close-up grass fades.
  for(let i=0;i<420;i++){
    p.fillStyle=i%2?'#3c431418':'#d4b76d15';
    p.fillRect(detail()*256,detail()*256,3+detail()*12,1+detail()*7);
  }
  for(let x=0;x<1024;x+=128)for(let y=0;y<1024;y+=128)
    pen.drawImage(p.canvas,x,y,128,128);
}

function waterwaysAndRoads(p:Pen){
  // Keep the original river corridor west and north of the runway.
  p.beginPath();
  p.moveTo(0,609);p.bezierCurveTo(134,605,93,504,211,497);
  p.bezierCurveTo(314,490,240,372,393,315);
  p.bezierCurveTo(457,289,410,246,532,198);
  p.bezierCurveTo(584,166,626,213,699,161);
  p.bezierCurveTo(731,128,786,165,855,118);
  for(const [width,tint] of [[13,'#23452ab3'],[8,'#aba67a'],[4,'#647d68'],[2,'#356564']] as const){
    p.lineWidth=width;p.strokeStyle=tint;p.stroke();
  }

  // Motueka homes lie on a 42 x 41 m grid starting 650 m east and 500 m
  // south of the runway. Put streets between those lots, never on their roofs.
  const street=(n:number)=>512+(650+42*(n+.5))*.128;
  const lane=(n:number)=>512+(500-41*(n+.5))*.128;
  const main=street(4),east=street(35);
  p.lineJoin='round';
  p.beginPath();
  for(const n of [2,15,30,55,72,85]){
    p.moveTo(main,lane(n));p.lineTo(east,lane(n));
  }
  p.moveTo(street(12),lane(55));p.lineTo(street(12),lane(2));
  p.moveTo(street(26),lane(85));p.lineTo(street(26),lane(15));
  p.moveTo(158,739);p.lineTo(373,739);p.lineTo(439,754);p.lineTo(580,754);
  p.moveTo(373,268);p.lineTo(515,278);p.lineTo(main,lane(55));
  p.lineWidth=1.35;p.strokeStyle='#605f47';p.stroke();
  p.lineWidth=.74;p.strokeStyle='#c4b48a';p.stroke();

  // Long north-south spines meet across the repeating sheet. Follow plot
  // boundaries, with gradual changes of course outside the airfield.
  p.beginPath();
  p.moveTo(158,-2);p.lineTo(158,1026);
  p.moveTo(373,-2);p.lineTo(373,746);p.lineTo(332,817);p.lineTo(332,863);
  p.lineTo(373,947);p.lineTo(373,1026);
  p.moveTo(main,-2);p.lineTo(main,638);p.lineTo(580,711);p.lineTo(580,842);
  p.lineTo(main,950);p.lineTo(main,1026);
  p.moveTo(east,-2);p.lineTo(east,580);p.lineTo(830,644);p.lineTo(830,810);
  p.lineTo(east,917);p.lineTo(east,1026);
  for(const [width,tint] of [[3.1,'#36432cac'],[2.1,'#b3a886'],[1.32,'#63635a'],[.25,'#dad0ad']] as const){
    p.lineWidth=width;p.strokeStyle=tint;p.stroke();
  }
}

/** Bake the existing 8 km ground tile. Preserve the caller's scale so
 * terrain UVs and later tree shadows share the same logical 1024 square. */
export function paintTasmanFields(pen:Pen){
  // Original plot generator immediately after the 601 x 801 terrain samples.
  // Additional paint never consumes a plot, scenery or collision RNG sample.
  const rand=sequence(1361430743),detail=sequence(84211);
  const alongRows=orchardRows(false,detail),acrossRows=orchardRows(true,detail);
  pen.save();
  pen.fillStyle='#807d52';pen.fillRect(0,0,1024,1024);
  for(let x=0;x<1024;){
    const w=19+Math.floor(rand()*33);
    const skew=.35*Math.sin(x*.016)+.12*Math.cos(x*.037);
    pen.save();
    pen.transform(1,skew,0,1,0,-x*skew);
    for(let y=-28;y<1052;){
      const rows=rand()<.36;
      const h=14+Math.floor(rand()*(rows?26:58));
      const palette=rows?orchard:pasture;
      pen.fillStyle=palette[Math.floor(rand()*palette.length)];
      pen.fillRect(x,y,w-.35,h-.35);
      const across=rand()<.5;
      if(rows){
        // A clear headland for turning, and a pair of light wheel ruts.
        pen.fillStyle='#c5b77c54';pen.fillRect(x+1,y+.6,w-2,1.1);
        pen.fillStyle='#8d986369';pen.fillRect(x+1,y+h-1.8,w-2,.8);
        const a=w-4,b=h-4;
        pen.drawImage(across?acrossRows:alongRows,0,0,2*a,2*b,x+2,y+2,a,b);
      }else{
        const spacing=3+detail()*4;
        pen.fillStyle='#f0df9b13';
        for(let d=1.8;d<(across?h:w)-2;d+=spacing){
          if(across)pen.fillRect(x+1,y+d,w-2,spacing*.42);
          else pen.fillRect(x+d,y+1,spacing*.42,h-2);
        }
      }
      if(rand()<.65){
        pen.fillStyle='#18261765';pen.fillRect(x,y,2.5,h-3);
        for(let d=0;d<h-3;d+=1.3){
          pen.fillStyle=d%3<1?'#415735':'#293f29';
          pen.fillRect(x-.35,y+d,.72+rand(),1.7);
        }
      }
      if(rand()<.28){
        pen.fillStyle='#283d24ad';pen.fillRect(x+2,y,w-5,1.2);
        pen.fillStyle='#68827c';pen.fillRect(x+2,y+.38,w-5,.43);
      }
      if(detail()<.26){
        pen.fillStyle='#c4b5899c';
        pen.fillRect(x+1.42,y,1,h-1.7);
        pen.fillRect(x,y+h-2.6,w*.42,.97);
        pen.fillStyle='#695f4370';pen.fillRect(x+1.8,y,.22,h-2);
      }
      y+=h;
    }
    pen.restore();
    x+=w;
  }
  mottling(pen,detail);
  waterwaysAndRoads(pen);
  pen.restore();
}
