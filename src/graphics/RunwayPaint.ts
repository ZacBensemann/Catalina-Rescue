import { CanvasTexture, SRGBColorSpace } from 'three';

type Random = () => number;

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
      c.fillStyle='#78777656';
      c.fillRect(x+1,y+2,2+wear()*7,2+wear()*5);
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
  // Seal patches with narrow tar seams, then pave over with fine aggregate.
  for(let i=0;i<92;i++){
    const x=4+wear()*95,y=wear()*height,w=7+wear()*22,h=10+wear()*61;
    c.fillStyle='#1e202354'; c.fillRect(x-1,y-1,w+2,h+2);
    c.fillStyle=i%3?'#393b3e':'#505153'; c.fillRect(x,y,w,h);
  }
  for(let i=0;i<70000;i++){
    c.fillStyle=rand()>.5?'#ffffff11':'#00000017';
    c.fillRect(rand()*128,rand()*height,2,4);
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
        c.fillStyle='#13131416';
        c.fillRect(x+side*track-1,start,3,length);
        c.fillStyle='#10101324';
        c.fillRect(x+side*track,start,1.3,length*.64);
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
