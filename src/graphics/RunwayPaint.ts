import { CanvasTexture, SRGBColorSpace } from 'three';

type Random = () => number;

/** Airfield turf also supplies the near-field grain on Tasman farmland. Keep
 * it tileable and centred on .80 linear so the terrain shader stays neutral. */
export function paintTurf(turf:HTMLCanvasElement,rand:Random,wear:Random) {
  const c=turf.getContext('2d')!;
  c.fillStyle='#d5dacb'; c.fillRect(0,0,512,512);
  // Enlarge three periodic grids into irregular wet and sun-dried patches.
  // Include the opposite edge in the source so filtered seams wrap cleanly.
  const swatch=document.createElement('canvas');
  const brush=swatch.getContext('2d')!;
  for(const size of [8,16,32]){
    swatch.width=swatch.height=size+2;
    for(let x=1;x<=size;x++)for(let y=1;y<=size;y++){
      const shade=wear();
      brush.fillStyle=shade<.25?'#526937':shade<.5?'#b6c18e':shade<.78?'#ebebcf':'#ffe29d';
      brush.fillRect(x,y,1,1);
    }
    brush.drawImage(swatch,1,size,size,1,1,0,size,1);
    brush.drawImage(swatch,1,1,size,1,1,size+1,size,1);
    brush.drawImage(swatch,size,0,1,size+2,0,0,1,size+2);
    brush.drawImage(swatch,1,0,1,size+2,size+1,0,1,size+2);
    c.globalAlpha=size===8?.18:.12;
    const step=512/size;
    c.drawImage(swatch,-step,-step,512+2*step,512+2*step);
  }
  c.globalAlpha=1;
  // A 32-pixel mower pass is just under 2 m on the grass strip. Vary the
  // pressure at the roller edge, leaving a thin sunlit return on one side.
  for(let x=0;x<512;x+=64){
    c.fillStyle='#2530201c'; c.fillRect(x,0,32,512);
    c.fillStyle='#25302010'; c.fillRect(x+2,0,2,512);
    c.fillStyle='#fff5b541'; c.fillRect(x+32,0,1,512);
  }
  // 1344 grid cells + 304 × 4 draws retain the original surface wear seed.
  for(let i=0;i<304;i++){
    c.fillStyle=i%3?'#3647291a':'#ffe9a53d';
    c.fillRect(wear()*512,wear()*512,1+wear()*5,3+wear()*19);
  }
  for(let i=0;i<24000;i++){
    c.fillStyle=i%2?'#33452878':'#fff5cb91';
    c.fillRect(rand()*512,rand()*512,.45+rand()*1.65,.7+rand()*4.1);
  }
}

function surface(height:number, colour:string) {
  const canvas=document.createElement('canvas');
  canvas.width=128;
  canvas.height=height;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle=colour;
  ctx.fillRect(0,0,128,height);
  return ctx;
}

/** Top of the existing 55 × 280 m apron. Keep its linear map and grey material tint. */
export function createApronTexture(wear:Random) {
  const c=surface(512,'#646464');
  const slabs=['#cfcec4','#dedbd0','#c6c8bd','#d9d9cc'];
  for(let x=0;x<128;x+=16)for(let y=0;y<512;y+=14){
    c.fillStyle=slabs[Math.floor(wear()*4)];
    c.fillRect(x,y,15.55,13.55);
    c.fillStyle='#fffde952';
    c.fillRect(x,y,15,.7);
    c.fillRect(x,y,.6,13);
    if(wear()<.12){
      const w=2+wear()*7,h=2+wear()*5;
      c.fillStyle='#78777656';
      c.fillRect(x+1,y+2,w,h);
      c.beginPath(); c.moveTo(x,y+1); c.lineTo(x+w,y+h);
      c.lineTo(x+w-1,y+h+2); c.lineTo(x+15,y+12);
      c.strokeStyle='#4b48433d'; c.lineWidth=.65; c.stroke();
    }
  }
  c.fillStyle='#beb78b';
  c.fillRect(0,0,4,512);
  for(let y=0;y<512;y++){
    c.fillStyle=y%3?'#a4ac55':'#888d46';
    c.fillRect(0,y,1+wear()*3,1);
  }
  // The northernmost hangar is off this slab. Bend the remaining lead-ins
  // towards the door centres and leave the yellow stop bars clear of the doors.
  // Dark wheel arcs into the hangars beneath the fresher lead-in paint.
  for(const offset of [-3,3]){
    c.beginPath();
    c.moveTo(25.5+offset,0); c.lineTo(25.5+offset,512);
    for(let z=-76;z<=134;z+=42){
      const y=(z+95)*512/280+offset*.8;
      c.moveTo(25.5+offset,y+23);
      c.quadraticCurveTo(25.5+offset,y,53,y);
      c.lineTo(104,y);
    }
    c.strokeStyle='#62584c29'; c.lineWidth=3; c.stroke();
    c.strokeStyle='#382f2830'; c.lineWidth=.9; c.stroke();
  }
  c.beginPath();
  c.moveTo(25.5,0); c.lineTo(25.5,512);
  for(let z=-76;z<=134;z+=42){
    const y=(z+95)*512/280;
    c.moveTo(25.5,y+23);
    c.quadraticCurveTo(25.5,y,53,y);
    c.lineTo(104,y);
    c.moveTo(104,y-5); c.lineTo(104,y+5);
    for(let i=0;i<20;i++){
      c.fillStyle='#3c342c17';
      c.fillRect(89+wear()*15,y-3+wear()*6,1+wear()*5,1+wear()*2);
    }
  }
  c.strokeStyle='#574d3596'; c.lineWidth=2.2; c.stroke();
  c.strokeStyle='#ffbc29ec'; c.lineWidth=1.1; c.stroke();
  for(let i=0;i<2800;i++){
    c.fillStyle=i%3?'#514e4625':'#fffde92c';
    c.fillRect(wear()*128,wear()*512,1,1+wear()*3);
  }
  return new CanvasTexture(c.canvas);
}

/** One baked strip for both approaches. Only the aggregate consumes the
 * scenery generator, exactly 70,000 × 3 calls as before the paint upgrade. */
export function createRunwayTexture(rand:Random,wear:Random) {
  const height=8192;
  const c=surface(height,'#454648');
  // Weathered shoulders, fresh asphalt around the traffic lane. Let the
  // changes across the 12 m width read from a low final without new geometry.
  const surfaceTone=c.createLinearGradient(0,0,128,0);
  for(const [offset,tone] of [[0,'#766f60'],[.08,'#575757'],[.24,'#4c4c4d'],
    [.35,'#404145'],[.5,'#48494c'],[.65,'#404145'],[.76,'#4c4c4d'],
    [.92,'#575757'],[1,'#766f60']] as const)surfaceTone.addColorStop(offset,tone);
  c.fillStyle=surfaceTone; c.fillRect(0,0,128,height);
  // Seal patches with narrow tar seams, then pave over with fine aggregate.
  for(let i=0;i<92;i++){
    const x=4+wear()*95,y=wear()*height,w=7+wear()*22,h=10+wear()*61;
    c.fillStyle='#1e202354'; c.fillRect(x-1,y-1,w+2,h+2);
    c.fillStyle=i%3?'#393b3e':'#505153'; c.fillRect(x,y,w,h);
    if(i%3===0){
      // Short tar-filled fractures from the shoulder to a repair.
      const edge=x<64?0:128;
      c.beginPath();
      c.moveTo(edge,y+h-6);
      c.lineTo((edge+x)*.5,y+h+4);
      c.lineTo((edge+x)*.5+3,y+h+2);
      c.lineTo(x<64?x:x+w,y+h);
      c.strokeStyle='#20212888'; c.lineWidth=1.15; c.stroke();
    }
  }
  for(let i=0;i<70000;i++){
    c.fillStyle=rand()>.5?'#ffffff11':'#00000017';
    c.fillRect(rand()*128,rand()*height,i%4===0?2:1.5,i%4===0?4:1.8);
  }
  for(let y=0;y<height;y+=4){
    c.fillStyle=y%12?'#928563af':'#756f52b0';
    c.fillRect(0,y,1+wear()*4,4);
    c.fillRect(128,y,-1-wear()*4,4);
  }
  for(const x of [31,97]){
    c.fillStyle='#1c1d213d'; c.fillRect(x,0,1.2,height);
    c.fillStyle='#c0bcb422'; c.fillRect(x+1.2,0,.8,height);
  }
  c.fillStyle='#eeeede';
  for(let i=0;i<25;i++)c.fillRect(62,(height-145)/2+(i-12)*300,4,145);
  for(const end of ['20','02']){
    c.save();
    if(end==='02'){c.translate(128,height);c.rotate(Math.PI);}
    // Threshold bars register with the end lamps at both pavement edges.
    for(let j=0;j<6;j++)c.fillRect(10+j*19,12,13,99);
    c.save();
    c.translate(64,170); c.scale(-1,-1.65);
    c.font='bold 72px Arial'; c.textAlign='center';
    c.fillText(end,0,0);
    c.restore();
    // Paired tyre deposits deepen at touchdown and feather out down-strip.
    for(let i=0;i<84;i++){
      const y=385+wear()*wear()*1350,x=59+wear()*10;
      const track=9+wear()*12,length=36+wear()*144;
      for(const side of [-1,1]){
        const start=y+wear()*14;
        const wheel=x+side*track;
        c.fillStyle='#13131413';
        c.fillRect(wheel-1,start,3,length);
        c.fillStyle='#10101331';
        c.fillRect(wheel,start,1.3,length*.36);
        c.fillStyle='#10101319';
        c.fillRect(wheel,start+length*.36,1.3,length*.44);
      }
    }
    c.restore();
  }
  // Chip the markings last so the paint remains broken up at ground level.
  c.fillStyle='#46474b68';
  for(let i=0;i<1100;i++){
    c.fillRect(61+wear()*5,wear()*height,1+wear(),1+wear()*2);
    const y=i%2?height-wear()*266:wear()*266;
    c.fillRect(wear()*128,y,1+wear(),1+wear()*2);
  }
  const texture=new CanvasTexture(c.canvas);
  texture.colorSpace=SRGBColorSpace;
  texture.anisotropy=8;
  return texture;
}
