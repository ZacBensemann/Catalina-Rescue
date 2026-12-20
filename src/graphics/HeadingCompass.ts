import * as THREE from 'three';

const span=84/360;
const northPhase=192.5;
const points=['N','E','S','W'];

function paint(width:number,height:number,draw:(c:CanvasRenderingContext2D)=>void){
  const canvas=document.createElement('canvas');
  canvas.width=width;canvas.height=height;
  draw(canvas.getContext('2d')!);
  const map=new THREE.CanvasTexture(canvas);
  map.colorSpace=THREE.SRGBColorSpace;
  map.anisotropy=4;
  return map;
}

function drum(){
  const map=paint(2048,224,c=>{
    const shade=c.createLinearGradient(0,0,0,224);
    shade.addColorStop(0,'#050d0d');
    shade.addColorStop(.34,'#20312f');
    shade.addColorStop(.76,'#0d1b1a');
    shade.addColorStop(1,'#020504');
    c.fillStyle=shade;c.fillRect(0,0,2048,224);
    c.textAlign='center';c.textBaseline='middle';
    // Put the wrap seam between two graduations, clear of the nearest letters.
    for(let deg=0;deg<360;deg+=5){
      const x=((deg+northPhase)%360)*2048/360;
      const major=deg%30===0, medium=deg%10===0;
      const w=major?13:medium?9:6;
      c.fillStyle=deg===0?'#ffad65':'#e7efcf';
      c.fillRect(x-w/2,6,w,major?44:medium?32:18);
      if(!major)continue;
      const cardinal=deg%90===0;
      c.font=cardinal?'bold 118px sans-serif':'bold 98px sans-serif';
      c.fillText(cardinal?points[deg/90]:String(deg/10),x,124,132);
      c.fillRect(x-6,194,12,24);
    }
  });
  map.wrapS=THREE.RepeatWrapping;
  map.repeat.x=span;
  return map;
}

function bezel(){
  return paint(432,324,c=>{
    const metal=c.createLinearGradient(0,0,40,324);
    metal.addColorStop(0,'#787968');metal.addColorStop(.08,'#373d38');
    metal.addColorStop(.55,'#232823');metal.addColorStop(1,'#101818');
    c.fillStyle=metal;
    c.beginPath();c.roundRect(4,4,424,316,49);c.fill();
    c.lineWidth=6;c.strokeStyle='#151c19';c.stroke();
    c.beginPath();c.roundRect(32,54,368,216,25);
    c.fillStyle='#080f10';c.fill();c.strokeStyle='#b49356';c.stroke();
    c.clearRect(48,72,336,180);
    for(const x of [47,385])for(const y of [30,294]){
      c.beginPath();c.arc(x,y,14,0,Math.PI*2);
      c.fillStyle='#9d9c86';c.fill();c.strokeStyle='#151b19';c.stroke();
      c.beginPath();c.moveTo(x-8,y+5);c.lineTo(x+8,y-5);c.stroke();
    }
    // Fixed lubber marks bracket the reading without covering its digits.
    c.fillStyle='#ffcf69';
    for(const y of [52,272]){
      c.beginPath();c.moveTo(197,y);c.lineTo(235,y);c.lineTo(216,y===52?95:229);c.fill();
    }
    c.font='bold 28px sans-serif';c.textAlign='center';
    c.fillStyle='#decfa8';c.fillText('MAG COMPASS',216,309);
  });
}

/** A fixed case and a single scrolling compass card. No canvas redraws in flight. */
export class HeadingCompass extends THREE.Group {
  readonly card=drum();

  constructor(housing:THREE.Material){
    super();
    this.name='Catalina heading compass';
    const outline=new THREE.Shape();
    outline.moveTo(-.054,-.054);
    outline.lineTo(.054,-.054);outline.quadraticCurveTo(.072,-.054,.072,-.036);
    outline.lineTo(.072,.036);outline.quadraticCurveTo(.072,.054,.054,.054);
    outline.lineTo(-.054,.054);outline.quadraticCurveTo(-.072,.054,-.072,.036);
    outline.lineTo(-.072,-.036);outline.quadraticCurveTo(-.072,-.054,-.054,-.054);
    const shell=new THREE.ExtrudeGeometry(outline,{depth:.10,bevelEnabled:false,curveSegments:4});
    shell.translate(0,0,-.05);
    this.add(new THREE.Mesh(shell,housing));
    const strip=new THREE.Mesh(new THREE.PlaneGeometry(.116,.064),
      new THREE.MeshBasicMaterial({map:this.card,toneMapped:false}));
    strip.position.z=.051;
    const face=new THREE.Mesh(new THREE.PlaneGeometry(.144,.108),
      new THREE.MeshBasicMaterial({map:bezel(),alphaTest:.45,toneMapped:false}));
    face.position.z=.052;
    this.add(strip,face);
    this.setHeading(0);
  }

  setHeading(degrees:number){
    // FlightDynamics and the HUD both increase clockwise from north.
    this.card.offset.x=(degrees+northPhase)/360-span/2;
  }
}
