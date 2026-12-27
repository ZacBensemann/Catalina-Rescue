import {BufferGeometry,Color,Float32BufferAttribute,Vector3} from 'three';

// The same three climbers move from the bivouac into the raft. Jacket,
// helmet and gaiter colours stay identifiable from a low pass.
const team=[
  {jacket:0xf54c0c,hat:0xf5e9ce,skin:0x995638,scarf:0x2e506f,size:1.03},
  {jacket:0x138cac,hat:0xffb11b,skin:0xe3a076,scarf:0xa12726,size:.95},
  {jacket:0xffbb09,hat:0xd92f18,skin:0xb06f4f,scarf:0x315831,size:1}
];
const navy=0x253449,rubber=0x191e29,boots=0x4a3430,foil=0xfdf5d7;
type Ring=[x:number,y:number,z:number,width:number,depth:number,colour:number];

/** Single indexed batch. Pass terrain relative to the tent site for standing
 * poses, or omit it to place the seated party on the raft's canvas floor. */
export function alpineParty(ground?:(x:number,z:number)=>number){
  const positions:number[]=[],colours:number[]=[],faces:number[]=[];
  const tint=new Color();
  const raft=!ground;
  for(const [i,{jacket,hat,skin,scarf,size}] of team.entries()){
    const [x,z,yaw]=raft?
      [[-1.26,.45,1.34],[.99,-.69,-.73],[.86,.93,-2.26]][i]:
      [[-1,2.5,.31],[1.45,1.16,-.69],[3.1,2.49,-.23]][i];
    const y=ground?ground(x,z):.19;
    const cos=Math.cos(yaw),sin=Math.sin(yaw);
    const hip=raft ? .5 : .88;
    const vertex=(u:number,v:number,w:number,colour:number,shade=1)=>{
      positions.push(x+size*(u*cos+w*sin),y+size*v,z+size*(w*cos-u*sin));
      tint.setHex(colour).multiplyScalar(shade);
      colours.push(tint.r,tint.g,tint.b);
    };
    // Transport a cross-section along each articulated limb. The joints
    // share normals, so bent knees and elbows stay smooth and sealed.
    function sweep(n:number,rings:Ring[]){
      const start=positions.length/3;
      const axis=new Vector3(),u=new Vector3(1,0,0),w=new Vector3();
      for(let j=0;j<rings.length;j++){
        const [a,b,c,width,depth,colour]=rings[j];
        const prev=rings[Math.max(0,j-1)],next=rings[Math.min(j+1,rings.length-1)];
        axis.set(next[0]-prev[0],next[1]-prev[1],next[2]-prev[2]).normalize();
        w.crossVectors(u,axis).normalize();
        u.crossVectors(axis,w).normalize();
        for(let k=0;k<n;k++){
          const angle=k*2*Math.PI/n;
          const dx=width*Math.sin(angle),dz=depth*Math.cos(angle);
          vertex(a+dx*u.x+dz*w.x,b+dx*u.y+dz*w.y,c+dx*u.z+dz*w.z,colour,
            .92+.12*Math.cos(angle-.65));
          if(j){
            const p=start+(j-1)*n+k,q=start+(j-1)*n+(k+1)%n;
            faces.push(p,q,p+n,p+n,q,q+n);
          }
        }
      }
      const end=start+(rings.length-1)*n;
      for(let k=1;k<n-1;k++)faces.push(start,start+k+1,start+k,end,end+k,end+k+1);
    }
    // Short reflective panels, shoulder webbing, belt buckle and visor.
    function panel(colour:number,u:number,v:number,w:number,width:number,h:number,lean=0){
      const k=positions.length/3;
      for(const s of [-1,1]){
        vertex(u-width/2+s*lean,v+s*h/2,w,colour);
        vertex(u+width/2+s*lean,v+s*h/2,w,colour);
      }
      faces.push(k,k+1,k+2,k+1,k+3,k+2);
    }
    const vest=raft?0xff6416:jacket;
    sweep(7,[
      [0,hip-.08,0,.19,.14,navy],[0,hip+.06,0,.214,.16,jacket],
      [0,hip+.15,0,.19,.15,rubber],[0,hip+.36,0,.239,.17,vest],
      [0,hip+.51,0,.24,.142,vest],[0,hip+.56,0,.135,.104,scarf]
    ]);
    panel(foil,0,hip+.15,.158,.066,.045);
    for(const side of [-1,1]){
      const foot=side*.157,offset=side*.112;
      // Sample each boot separately on uneven slopes. In the raft the
      // knees are tucked forward, with both soles resting on the floor.
      const toe=raft ? .47 : side*.09;
      const floor=ground?(ground(x+size*(foot*cos+toe*sin),z+size*(toe*cos-foot*sin))-y)/size:0;
      sweep(5,[
        [foot,floor+.01,toe+.047,.107,.177,rubber],
        [foot,floor+.105,toe+.033,.107,.17,boots],
        [foot,floor+.2,toe,.081,.088,rubber],
        [foot,raft ? .52 : .47,raft ? .412 : toe+.067,.105,.116,navy],
        [offset,hip,0,.113,.12,navy]
      ]);
      panel(raft?foil:rubber,side*.115,hip+.358,.162,.046,.308,side*.032);
      panel(foil,side*.115,hip+.39,.166,.107,.05);
      if(raft){
        sweep(6,[
          [side*.116,hip+.105,.145,.076,.064,rubber],
          [side*.119,hip+.247,.159,.114,.096,0xff8716],
          [side*.139,hip+.49,.117,.097,.087,0xffb322],
          [side*.108,hip+.545,.012,.082,.083,0xff7114]
        ]);
        panel(foil,side*.123,hip+.33,.253,.135,.056);
        panel(rubber,side*.125,hip+.201,.256,.206,.045);
      }
      const wave=(i===0 && (!raft || side<0)) || (i===2 && side>0 && !raft);
      const radio=i===1 && side<0 && !raft;
      const elbow=wave ? .74 : .209;
      const radius=wave ? .446 : .318;
      const hand=wave ? .523 : radio ? .119 : raft ? .155 : .34;
      const lift=wave ? 1.028 : radio ? .55 : raft ? .143 : -.031;
      const reach=wave ? .173 : radio ? .248 : raft ? .374 : .142;
      sweep(5,[
        [side*.176,hip+.445,0,.099,.102,jacket],
        [side*.258,hip+(wave ? .555 : .398),0,.104,.105,jacket],
        [side*radius,hip+elbow,.063,.092,.092,jacket],
        [side*(radius*.27+hand*.73),hip+elbow*.27+lift*.73,.017+reach*.73,.076,.076,jacket],
        [side*hand,hip+lift,reach,.064,.066,rubber],
        [side*hand,hip+lift+(wave ? .118 : radio ? .084 : -.064),reach+.045,.052,.052,rubber]
      ]);
    }
    if(raft){
      // The climbers sit on their strapped dry bags, above the wet floor.
      sweep(8,[
        [0,-.012,-.048,.262,.233,rubber],[0,.088,-.048,.317,.264,navy],
        [0,.292,-.048,.319,.261,navy],[0,.322,-.048,.32,.262,rubber],
        [0,.403,-.048,.304,.249,scarf],[0,.479,-.048,.245,.206,scarf]
      ]);
    }else{
      sweep(6,[
        [0,hip+.029,-.177,.151,.088,rubber],[0,hip+.177,-.21,.215,.136,navy],
        [0,hip+.505,-.21,.215,.134,navy],[0,hip+.586,-.184,.153,.111,scarf]
      ]);
      if(i===1){
        panel(rubber,-.111,hip+.61,.296,.093,.177);
        panel(rubber,-.139,hip+.746,.294,.014,.115);
      }
    }
    // A lifted chin above a neck gaiter, glacier glasses and shell helmet.
    const chin=hip+.572;
    sweep(7,[
      [0,chin-.047,0,.15,.131,scarf],[0,chin+.029,.021,.124,.124,scarf],
      [0,chin+.081,.035,.123,.133,skin],[0,chin+.174,.014,.145,.143,skin],
      [0,chin+.218,0,.155,.159,rubber],[0,chin+.268,0,.16,.166,hat],
      [0,chin+.344,-.006,.101,.097,hat]
    ]);
    sweep(4,[
      [0,chin+.084,.161,.032,.026,skin],[0,chin+.146,.151,.023,.022,skin]
    ]);
    panel(rubber,0,chin+.158,.161,.226,.063);
    panel(0x73aac0,.045,chin+.169,.164,.071,.017,.007);
    panel(foil,0,chin+.253,.169,.09,.045);
  }
  const mesh=new BufferGeometry();
  mesh.setAttribute('position',new Float32BufferAttribute(positions,3));
  mesh.setAttribute('color',new Float32BufferAttribute(colours,3));
  mesh.setIndex(faces);
  mesh.computeVertexNormals();
  return mesh;
}
