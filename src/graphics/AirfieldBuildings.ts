import {BufferGeometry, CanvasTexture, Float32BufferAttribute, Mesh, MeshStandardMaterial,
  SRGBColorSpace} from 'three';

// One 512x128 gable and one side wall per row. The final row holds three
// roof finishes. Gutters around the samples keep adjacent signs out of mips.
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
    for(let j=16;j<width;j+=16)rect('#d0d3c6',x+j,y,2,height);
    rect('#25374682',x-2,y+height+2,width+4,3);
  };
  for(let i=0;i<7;i++){
    const wall=['#dbd9c7','#a0afb1','#c4cbc5','#c9c8b7'][i%4];
    const trim=['#225363','#585f60','#883c2a','#314d6e'][i%4];
    const bay='0'+(7-i);
    c.save();
    c.translate(0,128*i);
    rect(wall,0,0,1024,128);
    rect(trim,0,88,1024,40);
    rect(trim,0,80,1024,4);
    ribs(0,0,1024,124);
    rect('#192a3538',0,113,1024,15);

    // Apron side. Hang the doors from one continuous overhead track.
    rect('#1b2b35',60,34,392,94);
    for(let j=0;j<6;j++){
      const x=64+j*64;
      rect(j%2?'#848f90':'#919c9b',x,39,62,80);
      rect(trim,x,87,62,32);
      ribs(x,39,62,80);
      rect('#d6ded1',x,39,2,74);
      panes(x+7,53,48,10);
      rect('#263844',x+(j<3?54:5),93,3,10);
    }
    // Partially retracted doors are a painted recess. Keep a striped
    // barrier across the sill because even these bays remain solid.
    if(i===1 || i===5){
      rect('#15222a',190,39,132,84);
      rect('#081722',204,47,104,59);
      for(let j=0;j<4;j++){
        rect('#576360',208+j*25,58,21,7);
        rect('#273843',208+j*25,94,14,12);
      }
      rect('#454a48',191,110,130,9);
      rect('#101b20',190,98,132,4);
      for(let j=190;j<322;j+=12)rect('#ffce56',j,98,6,4);
    }
    rect('#283639',53,32,406,5);
    rect('#101b2547',57,37,398,7);
    rect(trim,227,12,58,20);
    lettering('NZMK',256,27,15);
    for(const x of [14,458]){
      rect(trim,x,40,40,34);
      lettering(bay,x+20,66,25);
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
    rect('#26363b',420,78,23,42);
    rect('#b3bcb2',422,80,19,38);
    rect('#374c54',425,83,13,12);
    rect('#273744',436,100,4,2);
    c.restore();
  }
  for(let i=0;i<3;i++){
    c.save();
    c.translate(i*340,896);
    rect(['#747e7d','#415662','#909288'][i],0,0,340,128);
    ribs(0,0,340,128);
    for(let x=14;x<330;x+=24)rect('#1a303a47',x,0,2,128);
    for(let x=42+i*10;x<310;x+=84){
      rect('#374d56',x,42,16,44);
      rect('#adbfc0',x+1,43,14,40);
      rect('#5a7177',x,62,16,2);
    }
    rect('#b9c2bf',0,0,340,7);
    rect('#273845',0,118,340,10);
    c.restore();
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
  for(let i=0;i<7;i++){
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
    for(const sign of [-1,1]){
      const end=85+sign*16, edge=85+sign*17, side=15.5*sign;
      const tile=sign<0?6:518, row=i*128;
      face(tile,row+26,500,94,[end,0,side],[end,0,-side],[end,5.8,-side],[end,5.8,side]);
      face(tile,row+5,500,21,[end,5.8,side],[end,5.8,-side],[end,7.1,0]);
      face(518,row+26,500,94,[85-sign*16,0,side],[end,0,side],[end,5.8,side],[85-sign*16,5.8,side]);

      const roof=i%3*340+6, far=85-sign*17, eave=16*sign;
      face(roof,900,328,116,[far,5.95,eave],[edge,5.95,eave],[edge,7.3,0],[far,7.3,0]);
      // Close the underside of the overhang for low passes along the apron.
      face(roof,1016,328,4,[edge,5.75,eave],[far,5.75,eave],[far,7.1,0],[edge,7.1,0]);
      face(roof,1016,328,4,[far,5.75,eave],[edge,5.75,eave],[edge,5.95,eave],[far,5.95,eave]);
      face(roof,1016,328,4,[edge,5.75,eave],[edge,7.1,0],[edge,7.3,0],[edge,5.95,eave]);
      face(roof,1016,328,4,[edge,7.1,0],[edge,5.75,-eave],[edge,5.95,-eave],[edge,7.3,0]);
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
