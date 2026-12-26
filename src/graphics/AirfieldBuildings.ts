import {BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, MeshStandardMaterial,
  SRGBColorSpace} from 'three';

// From the far threshold towards the south apron. These are fictional
// tenants, with the same bay numbers on the doors and roof approaches.
const hangars=[
  {name:'FLIGHT SCHOOL',trim:'#215665',wall:'#d9d8c6',roof:'#456165'},
  {name:'AIR FREIGHT',trim:'#924325',wall:'#bdb9ab',roof:'#7e827b'},
  {name:'ENGINE SHOP',trim:'#354959',wall:'#cad1ce',roof:'#4e616c'},
  {name:'SKYDIVE',trim:'#ac4b20',wall:'#eee2c5',roof:'#984d33'},
  {name:'AIR CHARTER',trim:'#345368',wall:'#d0d4ca',roof:'#78868b'},
  {name:'MAINTENANCE',trim:'#425f4e',wall:'#aab7ad',roof:'#52665f'},
  {name:'AERO CLUB',trim:'#294b6b',wall:'#e0ddcb',roof:'#394e67'},
];

// One 512x128 gable and one side wall per row. Two rows of 256x64
// roof finishes below them leave one tile for the extruded metalwork.
function hangarAtlas(){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1024;
  const c=canvas.getContext('2d')!;
  const rect=(colour:string,x:number,y:number,w:number,h:number)=>{
    c.fillStyle=colour;
    c.fillRect(x,y,w,h);
  };
  const lettering=(text:string,x:number,y:number,size:number)=>{
    c.fillStyle='#fff6d9';
    c.font='900 '+size+'px Arial, sans-serif';
    c.textAlign='center';
    c.fillText(text,x,y);
  };
  const ribs=(x:number,y:number,width:number,height:number)=>{
    for(let j=0;j<width-2;j+=6){
      rect('#14263528',x+j,y,1,height);
      rect('#fffce62a',x+j+1,y,1,height);
    }
  };
  const panes=(x:number,y:number,width:number,height:number)=>{
    rect('#e6e6d4',x-2,y-2,width+4,height+4);
    rect('#192e3b',x,y,width,height);
    rect('#779096',x+2,y+2,width-4,height*.42);
    rect('#b8d6d94f',x+2,y+1,width-4,2);
    rect('#23394587',x,y+height*.5,width,2);
    for(let j=16;j<width;j+=16)rect('#d0d3c6',x+j,y,2,height);
    rect('#25374682',x-2,y+height+2,width+4,3);
  };
  for(let i=0;i<hangars.length;i++){
    const {wall,trim,name}=hangars[i];
    const bay='0'+(7-i);
    c.save();
    c.translate(0,128*i);
    rect(wall,0,0,1024,128);
    rect(trim,0,88,1024,40);
    rect(trim,0,80,1024,4);
    ribs(0,0,1024,124);
    rect('#192a3538',0,113,1024,15);
    // Stagger the streaks beneath the fasteners without touching the
    // terrain generator's random sequence.
    for(let j=0;j<1024;j+=24){
      const rust=(j*47+i*13)%19;
      rect('#58371c24',j,29,2,8+rust);
      rect('#14263575',j,32,2,2);
      rect('#5b371e35',j,112-rust,1,rust);
    }

    // Apron side. Hang the doors from one continuous overhead track.
    rect('#1b2b35',60,34,392,94);
    for(let j=0;j<6;j++){
      const x=64+j*64;
      rect(j%2?'#848f90':'#919c9b',x,39,62,80);
      rect(trim,x,87,62,32);
      rect(wall,x,84,62,3);
      ribs(x,39,62,80);
      rect('#23374458',x,115,62,4);
      rect('#29353850',x+59,39,3,80);
      for(let k=0;k<3;k++)rect('#bdc7b9',x+3+k*26,111,2,2);
      rect('#d6ded1',x,39,2,74);
      panes(x+7,53,48,10);
      rect('#263844',x+(j<3?54:5),93,3,10);
    }
    // Partially retracted doors are a painted recess. Keep a striped
    // barrier across the sill because even these bays remain solid.
    if(i===1 || i===5){
      rect('#15222a',190,39,132,84);
      rect('#081722',201,47,110,59);
      rect('#2d4145',201,79,110,26);
      // Receding rafters and high windows in the maintenance bays.
      for(let k=0;k<3;k++){
        rect('#44535a',196+k*5,42+k*4,120-k*10,2);
        for(const x of [196+k*5,313-k*5])rect('#3c5157',x,43+k*4,3,66-k*4);
      }
      for(let j=0;j<4;j++){
        rect('#83938c',208+j*25,58,21,7);
        rect('#445858',208+j*25,65,21,3);
        rect('#273843',208+j*25,94,14,12);
      }
      rect('#b96338',216,88,21,17);
      rect('#9caca8',272,82,19,23);
      for(let j=0;j<4;j++)rect('#1c3336',274,85+j*4,15,2);
      rect('#454a48',191,110,130,9);
      rect('#101b20',190,98,132,4);
      for(let j=190;j<322;j+=12)rect('#ffce56',j,98,6,4);
    }
    rect('#283639',53,32,406,5);
    rect('#101b2547',57,37,398,7);
    rect(trim,145,17,222,16);
    lettering(name,256,30,15);
    for(const x of [148,340])rect('#ffbd56',x,22,24,4);
    for(const x of [14,458]){
      rect(trim,x,40,40,34);
      lettering(bay,x+20,66,25);
      rect('#2b353b',x+4,82,32,18);
      for(let j=0;j<4;j++)rect('#839899',x+5,83+j*4,30,2);
      rect('#d7a142',x+4,106,32,3);
    }

    // The long wall faces aircraft on final. Keep the end signs large
    // enough to read at taxi distance, with a separate personnel door.
    c.translate(512,0);
    rect('#27344042',0,26,512,8);
    const sign=i===0 || i===6;
    if(sign){
      rect(trim,110,37,292,39);
      lettering('MOTUEKA',256,69,36);
    }
    for(let j=0;j<5;j++){
      if(sign && j>0 && j<4)continue;
      panes(30+j*96,50,64,20);
    }
    rect(trim,12,26,7,94);
    rect(trim,493,26,7,94);
    rect(trim,192,9,128,17);
    lettering('NZMK   '+bay,256,23,15);
    // Ladder, conduit, shuttered intake and weatherproof service panel.
    rect('#2c383c',34,77,50,26);
    for(let j=0;j<5;j++)rect('#98a69e',36,78+j*5,46,2);
    for(const x of [107,122])rect('#2c383c',x,26,2,84);
    for(let y=30;y<110;y+=6)rect('#b7beb2',108,y,14,2);
    rect('#2c383c',379,73,3,46);
    rect('#2c383c',379,76,34,3);
    rect('#2d3d43',369,88,23,26);
    rect('#aab3a7',369,86,20,24);
    rect('#ffd068',373,91,11,7);
    rect('#23303b',377,92,2,5);
    rect('#26363b',420,78,23,42);
    rect('#b3bcb2',422,80,19,38);
    rect('#374c54',425,83,13,12);
    rect('#273744',436,100,4,2);
    c.restore();
  }
  for(let i=0;i<hangars.length;i++){
    c.save();
    c.translate(i%4*256,896+Math.floor(i/4)*64);
    // Work in near-square physical texels for lettering on the shallow roof.
    c.scale(1,.5);
    rect(hangars[i].roof,0,0,256,128);
    for(let j=0;j<16;j++){
      const x=j*16;
      rect(j%3?'#e5d7af0d':'#10293619',x,0,16,128);
      rect('#142d3868',x,0,2,128);
      rect('#fdfadc47',x+2,0,1,128);
      rect('#202f3e40',x+3,82+(j*11+i*23)%30,3,16);
    }
    for(const x of [18,50,194,226]){
      rect('#142a35',x-2,28,15,59);
      rect('#a3b9bc',x,30,11,53);
      for(let y=32;y<83;y+=18)rect('#587981',x,y,11,4);
    }
    if(i===0 || i===6 || i===3){
      lettering(i===3?'SKYDIVE':'NZMK',128,74,i===3?24:34);
    }else{
      lettering('0'+(7-i),128,79,53);
      for(const x of [76,166])rect('#fff1cbad',x,41,13,35);
    }
    ribs(0,8,256,110);
    rect('#b9c2bf',0,0,256,9);
    rect('#273845',0,116,256,12);
    c.restore();
  }
  for(const [j,paint] of ['#263641','#b6bcb5','#e1a333','#56676a'].entries()){
    rect(paint,768+j*64,960,64,64);
  }
  const texture=new CanvasTexture(canvas);
  texture.colorSpace=SRGBColorSpace;
  texture.anisotropy=4;
  return texture;
}

type Point=[number,number,number];

/** One opaque batch in the airport group's local coordinates. The existing
 * 34 x 7.3 x 32 m contact envelopes include the projecting eaves. */
export function createAirfieldBuildings(){
  const positions:number[]=[],uv:number[]=[],indices:number[]=[];
  for(let i=0;i<hangars.length;i++){
    const z=i*42-118;
    const face=(x:number,y:number,w:number,h:number,a:Point,b:Point,c:Point,d?:Point)=>{
      const n=positions.length/3;
      const add=([px,py,pz]:Point,u:number,v:number)=>{
        positions.push(px,py,z+pz);
        uv.push((x+u*w)/1024,1-(y+v*h)/1024);
      };
      add(a,0,1);add(b,1,1);add(c,d?1:.5,0);
      indices.push(n,n+1,n+2);
      if(d){add(d,0,0);indices.push(n,n+2,n+3)}
    };
    // Projecting metalwork casts real shadows in the same indexed draw.
    // Each face samples inside a 64 px colour swatch on the atlas.
    const metal=(swatch:number,a:Point,b:Point,c:Point,d:Point)=>
      face(784+swatch*64,976,32,32,a,b,c,d);
    const box=(x:number,y:number,d:number,w:number,h:number,depth:number,paint:number,cap=paint)=>{
      const l=x-w/2,r=x+w/2,f=d-depth/2,b=d+depth/2,t=y+h;
      metal(paint,[l,y,f],[l,y,b],[l,t,b],[l,t,f]);
      metal(paint,[r,y,b],[r,y,f],[r,t,f],[r,t,b]);
      metal(paint,[r,y,f],[l,y,f],[l,t,f],[r,t,f]);
      metal(paint,[l,y,b],[r,y,b],[r,t,b],[l,t,b]);
      metal(cap,[l,t,b],[r,t,b],[r,t,f],[l,t,f]);
      if(y>0)metal(0,[l,y,f],[r,y,f],[r,y,b],[l,y,b]);
    };
    // Door rail, flashing and guards stop short of the 68 m apron edge.
    box(68.73,5.12,0,.62,.24,25.5,0,1);
    for(const side of [-1,1]){
      box(68.86,0,12.28*side,.36,5.13,.28,3);
      box(68.55,0,12.6*side,.28,1.14,.28,2);
      box(68.55,1.14,12.6*side,.28,.15,.28,0);
    }
    for(const sign of [-1,1]){
      const end=85+sign*16, edge=85+sign*17, side=15.5*sign;
      const tile=sign<0?6:518, row=i*128;
      face(tile,row+26,500,94,[end,0,side],[end,0,-side],[end,5.8,-side],[end,5.8,side]);
      face(tile,row+5,500,21,[end,5.8,side],[end,5.8,-side],[end,7.1,0]);
      face(518,row+26,500,94,[85-sign*16,0,side],[end,0,side],[end,5.8,side],[85-sign*16,5.8,side]);

      const far=85-sign*17,eave=16*sign;
      face(i%4*256+4,900+Math.floor(i/4)*64,248,56,
        [far,5.95,eave],[edge,5.95,eave],[edge,7.3,0],[far,7.3,0]);
      // Close the underside of the overhang for low passes along the apron.
      metal(0,[edge,5.75,eave],[far,5.75,eave],[far,7.1,0],[edge,7.1,0]);
      metal(0,[far,5.75,eave],[edge,5.75,eave],[edge,5.95,eave],[far,5.95,eave]);
      metal(1,[edge,5.75,eave],[edge,7.1,0],[edge,7.3,0],[edge,5.95,eave]);
      metal(1,[edge,7.1,0],[edge,5.75,-eave],[edge,5.95,-eave],[edge,7.3,0]);
      // Piped gutters, personnel door canopy and a raised ventilation cowl.
      box(85-15*sign,0,15.63*sign,.24,5.79,.3,1);
      box(85+11.2*sign,2.66,15.7*sign,2.1,.15,.54,0,1);
      const vent=85+(i%3-1)*2.5;
      box(vent,6.18,11.7*sign,4.2,.5,1.36,0);
      box(vent,6.68,11.7*sign,4.6,.14,1.7,1);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mesh=new Mesh(geometry,new MeshStandardMaterial({map:hangarAtlas(),roughness:.78}));
  mesh.name='Motueka hangars';
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}
