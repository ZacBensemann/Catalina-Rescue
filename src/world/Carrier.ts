// One hand-painted chart of the flight deck, in ship coordinates. Positive z
// is aft, so that the launch numbers read correctly from the pilot's seat.
import * as THREE from 'three';
import {attachArt} from '../graphics/BlenderArt.ts';

function deckPaint(number:number) {
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=384;
  canvas.height=2304;
  const c=canvas.getContext('2d');
  if(!c)return null;
  c.scale(canvas.width/38,canvas.height/270);
  c.translate(19,135);
  let seed=72;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  const rect=(color:string,x:number,z:number,w:number,l:number)=>{
    c.fillStyle=color;
    c.fillRect(x,z,w,l);
  };
  const white='#ede9ce',amber='#f5b740',metal='#394953';
  rect('#41474a',-19,-135,38,270);
  // Planking, staggered seams and tie-downs.
  for(let z=-135;z<135;z+=.36){
    for(let x=-19-random()*10;x<19;x+=10){
      const v=Math.floor(94+random()*23);
      rect('rgb('+v+','+(v+2)+','+(v-1)+')',x,z,9.96,.335);
    }
  }
  for(let x=-16;x<=16;x+=2){
    for(let z=-132;z<133;z+=3)rect('#28343b',x-.09,z-.09,.18,.18);
  }
  // Inset lift plates with hazard stripes across the forward and aft lips.
  for(const z of [-81,23,86]){
    rect(metal,-7.3,z-8.3,14.6,16.6);
    rect('#747b78',-7,z-8,14,16);
    for(let x=-7;x<7;x+=.9){
      for(const dz of [-8,7.65])rect(amber,x,z+dz,.5,.35);
    }
  }
  for(const s of [-1,1]){
    rect(metal,s*18.5-.5,-135,1,270);
    rect(white,s*17.65-.12,-135,.24,270);
    rect(white,s*9-.16,-135,.32,270);
    for(let z=-130;z<132;z+=10)rect(white,s*9-.85,z,1.7,.36);
    for(let z=-135;z<135;z+=2)rect(amber,s*18.4-.22,z,.44,.85);
    // Catapult tracks and edge of the trolley channel.
    rect('#293137',s*3.4-.19,-135,.38,89);
    rect('#b5bbbf',s*3.4-.05,-135,.1,89);
    rect(white,s*5.5-2.5,-130,5,.45);
    for(let x=10;x<17;x+=1.2)rect(white,s*x-.3,125,.6,8);
  }
  for(let z=-113;z<116;z+=9)rect(amber,-.24,z,.48,5.6);
  // Arrow chevrons down the centre of the launch lane.
  for(let z=-112;z<115;z+=36){
    c.beginPath();
    c.moveTo(-1.6,z+2); c.lineTo(0,z); c.lineTo(1.6,z+2);
    c.strokeStyle=amber;c.lineWidth=.48;c.stroke();
  }
  for(const z of [50,57,64,71]){
    rect('#282e31',-15,z,30,.18);
    for(const x of [-16,15])rect(amber,x,z-.3,1,.6);
  }
  c.font='bold 14px sans-serif';
  c.textAlign='center';
  c.fillStyle=white;
  c.fillText(String(number),0,-117);
  c.fillText(String(number),0,132);
  // Wheel tracks and flecks of weathered paint, reproducible on every load.
  for(let i=0;i<98;i++){
    const x=(i%2?1:-1)*(1+random()*1.9);
    rect('rgba(13,22,30,.11)',x,random()*256-135,.14+random()*.18,12+random()*38);
  }
  for(let i=0;i<6200;i++)rect('rgba(28,41,54,.24)',random()*38-19,random()*270-135,.12+random()*.45,.12);
  const paint=new THREE.CanvasTexture(canvas);
  paint.colorSpace=THREE.SRGBColorSpace;
  paint.anisotropy=4;
  return paint;
}

/** Fixed fleet carrier, waterline y=0. Launch from positive Z towards -Z. */
export function createCarrier(number=47):THREE.Group {
  const ship=new THREE.Group();
  ship.name='Fleet carrier '+number;
  const xyz:number[]=[],colors:number[]=[],indices:number[]=[];
  const steel=0x617885, shadow=0x283b4b, light=0x9baeb5, glass=0x183748, gold=0xffad39;
  const tint=new THREE.Color();
  const cube=new THREE.BoxGeometry();
  function box(color:number,x:number,y:number,z:number,w:number,h:number,l:number,tilt=0){
    const start=xyz.length/3, p=cube.attributes.position;
    const cos=Math.cos(tilt),sin=Math.sin(tilt);
    tint.setHex(color);
    for(let i=0;i<p.count;i++){
      const py=p.getY(i)*h,pz=p.getZ(i)*l;
      xyz.push(x+w*p.getX(i),y+cos*py-sin*pz,z+sin*py+cos*pz);
      const value=py<0 ? .68 : 1;
      colors.push(tint.r*value,tint.g*value,tint.b*value);
    }
    for(const i of cube.index!.array)indices.push(start+i);
  }

  // Waterline stations follow the flared bow, hangar and squared-off stern.
  const stations=[[-134,.3],[-123,5],[-100,11],[-65,14],[69,14],[106,12],[127,9]];
  for(const s of [-1,1]){
    for(const [bottom,top,col] of [[-5,1.1,0x9a4034],[1.1,2.5,0x1e2b33],[2.5,9,steel],[9,16,shadow]]){
      const start=xyz.length/3;
      tint.setHex(col);
      stations.forEach(([z,r],i)=>{
        for(const y of [bottom,top]){
          const flare=1+y*.013;
          xyz.push(s*r*flare,y,z);
          const value=y===bottom ? .59 : 1;
          colors.push(tint.r*value,tint.g*value,tint.b*value);
        }
        const j=start+i*2;
        if(i)indices.push(j-2,j-1,j,j,j-1,j+1);
      });
    }
  }
  box(steel,0,7,126.9,18,18,.3);
  box(shadow,0,7,-133.9,.66,18,.3);
  box(steel,0,16.9,0,37.9,2.1,269.9);
  for(const s of [-1,1]){
    box(shadow,s*18.4,15.7,0,1.2,.55,262);
    box(light,s*19,17.6,0,.16,.32,270);
    for(let z=-94;z<=94;z+=8){
      box(steel,s*15.3,12.5,z,1,6,1.4);
      box(light,s*16.5,15.45,z,4.1,.7,1.6);
      box(steel,s*15,9,z,2.2,.6,8);
    }
    for(let z=-130;z<=130;z+=10)box(z>115?0xed513e:gold,s*19,17.8,z,.44,.32,.65);
    // Paired batteries along the galleries, below the aircraft wing line.
    for(const z of [-103,-76,-47,42,77,105]){
      box(steel,s*18,14,z,7,.85,8);
      box(shadow,s*19,15,z,4.3,1.5,5);
      box(light,s*19,15.9,z,3.3,.6,3.5);
      for(const dx of [-.56,.56])box(shadow,s*19+dx,16.6,z+Math.sign(z)*2.4,.33,.33,4.6,-Math.sign(z)*.34);
    }
  }
  // Starboard island with an overhanging glass bridge, stack and flag mast.
  box(steel,16,18,-8,11,.5,58);
  box(steel,16,23,-9,8,10,47);
  box(shadow,16,28,-9,8.6,.8,47.5);
  for(const [y,z,w,l] of [[24,-22,12,27],[29,-23,11,23],[33,-25,9,13]]){
    box(light,16,y,z,w,2.5,l);
    box(glass,16,y+1.8,z,w+.05,1.15,l+.05);
    box(light,16,y+2.62,z,w+.9,.46,l+.9);
    for(const side of [-1,1]){
      for(let dz=-l/2;dz<=l/2;dz+=2)box(light,16+side*w/2,y+1.8,z+dz,.17,1.2,.18);
      for(let dx=-w/2;dx<=w/2;dx+=2)box(light,16+dx,y+1.8,z+side*l/2,.18,1.2,.17);
    }
  }
  box(steel,16,31,3,6,10,12);
  box(shadow,16,36,3,6.4,2,12.4);
  for(const z of [0,6])box(0x101e24,16,37.2,z,4,.6,4);
  box(steel,16,41,-22,.6,20,.6);
  for(const y of [39,43,47])box(shadow,16,y,-22,10,.24,.3);
  for(let x=12;x<=20;x++)box(steel,x,48.8,-22,.16,3.5,.2);
  box(light,16,50.5,-22,8.6,.18,.18);
  box(0xb52623,16,51.8,-20,.13,1.6,4);
  box(0xf3e6c9,16,51.8,-20,.16,.44,4);
  cube.dispose();

  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const hull=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:.76,metalness:.16,side:THREE.DoubleSide}));
  const deck=new THREE.Mesh(new THREE.PlaneGeometry(38,270),new THREE.MeshStandardMaterial({map:deckPaint(number),roughness:.87}));
  deck.rotation.x=-Math.PI/2;
  deck.position.y=18;
  hull.name='Hull and island';
  deck.name='Flight deck';
  hull.receiveShadow=deck.receiveShadow=true;
  ship.add(hull,deck);
  attachArt(ship,'carrier');
  return ship;
}
