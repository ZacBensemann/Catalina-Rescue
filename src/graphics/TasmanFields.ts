type Pen=CanvasRenderingContext2D;
export type HedgeSpan=(x:number,start:number,end:number)=>void;

const orchard=['#526949','#678053','#7b794c','#496344'];
const pasture=['#8c9260','#ad9d69','#73885c','#977453','#a4a874','#809562','#b5a475','#826851'];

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

// Copy small sections of different planting ages. The alley shadows, gaps
// in the rows and lit crown edges then survive mip filtering at altitude.
function orchardRows(spacing:number,detail:()=>number){
  if(!(spacing>=1))throw new RangeError('Orchard spacing must span at least one texel');
  const p=stamp(160);
  for(let x=1;x<160;x+=spacing){
    const young=detail()<.18;
    p.fillStyle='#c9bd824c';
    p.fillRect(x-1.8,0,1.1,160);
    p.fillStyle='#132f2372';
    p.fillRect(x+.6,0,spacing*.57,160);
    const leaf=young?'#8e9b56':'#66844a';
    for(let y=detail()*3-3;y<160;y+=spacing*.63){
      if(detail()<.045)continue;
      const size=(young ? .43 : .66)*spacing*(.8+.3*detail());
      const left=x+.3*detail()-size*.28;
      p.fillStyle='#172f25cf';
      p.fillRect(left+1,y+.7,size,size);
      p.fillStyle=detail()<.24?'#486641':leaf;
      p.fillRect(left,y,size,size*.9);
      p.fillStyle=young?'#e1cc8378':'#bac96b9f';
      p.fillRect(left,y,size*.68,size*.38);
    }
  }
  return p.canvas;
}

// Seamless value noise. One low-resolution wash covers the whole sheet,
// breaking up both the rectangular fields and the repeating fine grain.
function wash(detail:()=>number){
  const p=stamp(256),pixels=p.createImageData(256,256);
  const field=new Float32Array(256*256);
  for(const cells of [8,24,64]){
    const grid=Float32Array.from({length:cells*cells},()=>detail()-.5);
    for(let y=0;y<256;y++){
      const v=y*cells/256,j=Math.floor(v),a=j*cells,b=(j+1)%cells*cells;
      const t=(v-j)**2*(3-2*(v-j));
      for(let x=0;x<256;x++){
        const u=x*cells/256,i=Math.floor(u),next=(i+1)%cells;
        const s=(u-i)**2*(3-2*(u-i));
        field[y*256+x]+=(1-t)*(grid[a+i]*(1-s)+grid[a+next]*s)
          +t*(grid[b+i]*(1-s)+grid[b+next]*s);
      }
    }
  }
  for(let i=0;i<field.length;i++){
    const warm=field[i]>0,k=i*4;
    pixels.data[k]=warm?222:30;
    pixels.data[k+1]=warm?188:72;
    pixels.data[k+2]=warm?108:48;
    pixels.data[k+3]=Math.abs(field[i])*66;
  }
  p.putImageData(pixels,0,0);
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
  pen.drawImage(wash(detail),0,0,1024,1024);
  for(let x=0;x<1024;x+=128)for(let y=0;y<1024;y+=128)
    pen.drawImage(p.canvas,x,y,128,128);
}

function pastureRows(p:Pen,w:number,h:number,cut:boolean,detail:()=>number){
  const spacing=2.2+detail()*3.3;
  const bend=(detail()-.5)*Math.min(6,w*.22);
  p.beginPath();
  for(let d=2.4;d<w-2;d+=spacing){
    p.moveTo(d,1.6);
    p.quadraticCurveTo(d+bend,h*.6,d,h-1.6);
  }
  p.lineWidth=spacing*.47;
  p.strokeStyle=cut?'#ffe6a22c':'#d0df8b19';
  p.stroke();
  // Harvested paddocks retain irregular groups of baled hay.
  if(!cut || detail()>.43)return;
  for(let y=3+detail()*3;y<h-2;y+=4+detail()*3){
    const x=3+detail()*(w-6);
    p.fillStyle='#513e28ab';p.fillRect(x+.45,y+.45,1.25,.95);
    p.fillStyle='#ebcf8d';p.fillRect(x,y,1.15,.83);
  }
}

function farmTrack(p:Pen,w:number,h:number,gate:number,detail:()=>number){
  const stop=2+detail()*(w-6);
  p.beginPath();
  p.moveTo(0,gate);
  p.quadraticCurveTo(stop,gate,stop,Math.min(h-2,gate+4));
  p.lineTo(stop,h-2);
  p.quadraticCurveTo(stop,h-.8,Math.min(stop+3,w-1),h-.8);
  p.lineWidth=1.38;p.strokeStyle='#53453169';p.stroke();
  p.lineWidth=1;p.strokeStyle='#dec993b3';p.stroke();
  p.lineWidth=.32;p.strokeStyle='#847451ad';p.stroke();
}

// Reuse eight shelterbelt strips instead of repainting every tree down
// every boundary. Each plot samples its own section at two texels per unit.
function shelterbelts(){
  const random=sequence(4071),p=stamp(192);
  for(let i=0;i<8;i++){
    const dense=i<5;
    for(let y=0;y<192;y+=2.6){
      if(random()<.035)continue;
      const x=i*12,width=(.72+random())*(dense?2:1.46);
      p.fillStyle='#17231788';p.fillRect(x+1.72,y+.88,width*1.36,3.68);
      p.fillStyle=dense?'#223922':'#34452c';p.fillRect(x,y,width,3.66);
      p.fillStyle=dense?'#687c3e':'#82954c';p.fillRect(x,y,width*.63,1.44+random()*1.12);
    }
  }
  return p.canvas;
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

function plot(p:Pen,x:number,y:number,w:number,h:number,rows:boolean,across:boolean,
  colour:string,hedge:boolean,ditch:boolean,plants:HTMLCanvasElement[],belts:HTMLCanvasElement,detail:()=>number,
  boundary?:HedgeSpan){
  p.save();
  p.translate(x,y);
  p.fillStyle=colour;
  p.fillRect(0,0,w-.35,h-.35);
  p.save();
  if(across)p.transform(0,1,1,0,0,0);
  const span=across?h:w,length=across?w:h;
  if(rows){
    const image=plants[Math.floor(detail()*plants.length)];
    const a=span-4,b=length-4;
    p.drawImage(image,detail()*35,detail()*35,2*a,2*b,2,2,a,b);
    // Vehicles turn across the ends of the tree rows. Longer blocks also
    // have a central service lane for fruit collection.
    p.fillStyle='#d8bf8392';
    p.fillRect(1,.8,span-2,.85);
    p.fillRect(1,length-1.8,span-2,.85);
    if(length>27 && detail()<.5){
      const lane=length*(.4+detail()*.2);
      p.fillRect(1,lane,span-2,1.32);
      p.fillStyle='#78684387';p.fillRect(1,lane+.42,span-2,.48);
    }
  }else if(detail()<.8){
    pastureRows(p,span,length,colour===pasture[1] || colour===pasture[6],detail);
  }
  p.restore();
  const gate=detail()<.35?2+detail()*(h-9):-10;
  if(gate>0)farmTrack(p,w,h,gate,detail);
  if(hedge){
    const sx=12*Math.floor(detail()*8),sy=detail()*44;
    const strip=(a:number,b:number)=>{
      p.drawImage(belts,sx,sy+2*a,8,2*(b-a),-.26,a,4,b-a);
      // The strip's left edge is the pivot for the field skew. Its path
      // stays north-south, with the same openings as the painted farm gates.
      boundary?.((x-512)/.128,(y+a-512)/.128,(y+b-512)/.128);
    };
    if(gate>0)strip(0,gate-1.2);
    strip(gate>0?gate+1.2:0,h-2);
  }
  if(ditch){
    p.fillStyle='#283d24ad';p.fillRect(2,0,w-5,1.2);
    p.fillStyle='#68827c';p.fillRect(2,.38,w-5,.43);
  }
  p.restore();
}

/** Bake the existing 8 km ground tile. Preserve the caller's scale so
 * terrain UVs and later tree shadows share the same logical 1024 square. */
export function paintTasmanFields(pen:Pen,boundary?:HedgeSpan){
  // Original plot generator immediately after the 601 x 801 terrain samples.
  // Additional paint never consumes a plot, scenery or collision RNG sample.
  const rand=sequence(1361430743),detail=sequence(84211);
  const plants=[3.7,4.7,6].map(spacing=>orchardRows(spacing,detail));
  const belts=shelterbelts();
  pen.save();
  pen.fillStyle='#807d52';pen.fillRect(0,0,1024,1024);
  for(let x=0;x<1024;){
    const w=Math.min(1024-x,19+Math.floor(rand()*33));
    const skew=.35*Math.sin(x*.016)+.12*Math.cos(x*.037);
    pen.save();
    pen.transform(1,skew,0,1,0,-x*skew);
    const wrapped:(()=>void)[]=[];
    for(let y=-28;y<1052;){
      const rows=rand()<.36;
      const h=14+Math.floor(rand()*(rows?26:58));
      const palette=rows?orchard:pasture;
      const colour=palette[Math.floor(rand()*palette.length)];
      const across=rand()<.5,hedge=rand()<.65;
      // Advance the original RNG once per former shelterbelt crown.
      if(hedge)for(let d=0;d<h-3;d+=1.3)rand();
      const ditch=rand()<.28;
      if(y<996){
        const seed=Math.imul(x*1080+y+29,0x9e3779b1);
        plot(pen,x,y,w,h,rows,across,colour,hedge,ditch,plants,belts,sequence(seed),boundary);
        // Repeat only the first headlands under the lower edge of each
        // skewed strip, so the same rows continue across the tile seam.
        if(y<25){
          const bottom=y+1024;
          wrapped.push(()=>plot(pen,x,bottom,w,h,rows,across,colour,hedge,ditch,plants,belts,sequence(seed)));
        }
      }
      y+=h;
    }
    for(const wrap of wrapped)wrap();
    pen.restore();
    x+=w;
  }
  mottling(pen,detail);
  waterwaysAndRoads(pen);
  pen.restore();
}
