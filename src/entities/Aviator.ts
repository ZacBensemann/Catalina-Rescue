import {BufferGeometry,Color,Float32BufferAttribute,Quaternion,Vector3} from 'three';

type Point=[number,number,number];
type Ring=[distance:number,width:number,depth:number,paint:number,offset?:number];

/** Eye origin, facing -Z. One material and one draw, including the webbing.
 * The compact crew variant omits details hidden below the cockpit sill. */
export function aviator(kit:'civilian'|'period'='period',compact=false){
  const civil=kit==='civilian';
  const suit=civil?0x254e6b:0x676846,fold=civil?0x416e87:0x929066;
  const hat=civil?0x243952:0x644334,hide=civil?0x26303a:0x402820;
  const strap=civil?0xe1752a:0xd4b472,metal=0xb7bab1,ink=0x141a20,skin=0xb87754;
  const vertices:number[]=[],colors:number[]=[],indices:number[]=[];
  const up=new Vector3(0,1,0),v=new Vector3(),q=new Quaternion(),color=new Color();
  // Sweep elliptical sections along each bone. Thin bands share a ring
  // with the cloth underneath so the seams cannot flicker at distance.
  function sweep(base:Point,end:Point,n:number,rings:Ring[]){
    const origin=new Vector3(...base),axis=new Vector3(...end).sub(origin);
    const length=axis.length();
    q.setFromUnitVectors(up,axis.normalize());
    const start=vertices.length/3;
    for(const [t,w,d,c,z=0] of rings){
      const ring=vertices.length/3;
      for(let i=0;i<n;i++){
        const a=(i+.5)*Math.PI*2/n;
        v.set(w*Math.cos(a),length*t,z-d*Math.sin(a)).applyQuaternion(q).add(origin);
        vertices.push(v.x,v.y,v.z);
        color.setHex(c).multiplyScalar(.78+.22*t);
        colors.push(color.r,color.g,color.b);
        if(ring===start)continue;
        const l=ring+i,r=ring+(i+1)%n;
        indices.push(l-n,r-n,l,l,r-n,r);
      }
    }
    const last=vertices.length/3-n;
    for(let j=1;j<n-1;j++)indices.push(start,start+j+1,start+j,last,last+j,last+j+1);
  }
  function band(a:Point,b:Point,w:number,d:number,c:number,n=4){
    sweep(a,b,n,[[0,w,d,c],[1,w,d,c]]);
  }
  // Seat, cinched waist, flight jacket, raised collar and neck.
  sweep([0,-.65,.062],[0,-.077,.006],compact?6:10,[
    [0,.149,.113,hide],[.18,.185,.13,suit],[.34,.176,.116,suit],
    [.62,.217,.155,fold],[.76,.228,.125,suit],[.84,.121,.099,strap],[1,.078,.078,skin]
  ]);
  sweep([0,-.136,-.029],[0,.151,.011],compact?8:12,[
    [0,.061,.081,skin],[.16,.1,.111,skin],[.45,.124,.137,skin],
    [.56,.132,.147,hat],[.79,.119,.136,hat],[.96,.064,.081,hat],[1,.024,.032,hat]
  ]);
  for(const s of [-1,1]){
    // Twin smoked lenses with rolled rims and a cool sky reflection.
    sweep([s*.052,.011,-.103],[s*.059,.013,-.165],6,[
      [0,.078,.055,ink],[.67,.068,.046,metal],[.79,.063,.04,ink],[1,.055,.03,0x34667b]
    ]);
    sweep([s*.103,-.008,.008],[s*.167,-.008,.008],6,[
      [0,.067,.073,hide],[.68,.061,.071,ink],[1,.042,.05,civil?0x438581:0x837049]
    ]);
    // Straps wrap over the shoulder and converge at the lap buckle.
    sweep([s*.055,-.554,-.088],[s*.153,-.195,-.053],4,[
      [0,.039,.014,strap],[.6,.042,.017,strap,-.057],[1,.043,.016,strap]
    ]);
    const shoulder:Point=[s*.181,-.241,.014],elbow:Point=[s*.228,-.472,-.082];
    const hand:Point=[civil?s*.134:s<0?-.221:.033,civil?-.401:-.377,civil?-.492:s<0?-.371:-.449];
    sweep(shoulder,elbow,compact?5:6,[
      [-.17,.049,.049,fold],[.14,.09,.092,suit],[.8,.077,.076,suit],[1.15,.051,.061,fold]
    ]);
    sweep(elbow,hand,5,[
      [-.09,.061,.065,suit],[.28,.081,.077,fold],[.81,.048,.049,suit]
    ]);
    sweep(elbow,hand,5,[
      [.74,.054,.057,hide],[.97,.05,.064,hat],[1.13,.034,.042,hide]
    ]);
    if(compact)continue;
    band([s*.145,-.19,-.065],[s*.143,-.18,.113],.037,.022,strap);
    band([s*.142,-.179,.103],[s*.061,-.55,.197],.036,.023,strap);
    band([s*.111,-.373,-.134],[s*.126,-.324,-.134],.051,.019,metal);
    band([s*.114,-.362,-.145],[s*.123,-.335,-.145],.032,.014,ink);
    band([s*.113,.055,.008],[s*.064,.134,.01],.016,.02,hide);
    band([s*.127,-.036,-.011],[s*.041,-.124,-.074],.014,.012,ink);
    band([s*.032,.026,-.166],[s*.081,.022,-.164],.005,.006,0x8dced2);
    band([s*.114,-.572,.08],[s*.124,-.54,-.421],.102,.091,suit,7);
    const [x,y,z]=hand;
    band([x-s*.038,y+.015,z+.055],[x-s*.033,y+.046,z-.01],.021,.023,hat,5);
    for(let k=0;k<3;k++){
      const h=y-.031+.021*k;
      band([x-s*.031,h,z-.042],[x+s*.033,h,z-.042],.013,.016,hide);
    }
  }
  if(civil){
    band([0,.068,-.104],[0,.064,-.201],.149,.012,hat,6);
    band([-.022,-.069,-.131],[.022,-.069,-.131],.005,.006,hide);
    band([0,-.033,-.134],[0,-.014,-.15],.014,.017,skin);
    band([-.148,-.018,-.027],[-.094,-.069,-.164],.007,.007,ink);
    band([-.1,-.069,-.164],[-.037,-.069,-.17],.014,.018,ink,6);
  }else{
    sweep([0,-.049,-.095],[0,-.072,-.186],8,[
      [0,.104,.067,hide],[.57,.079,.055,0x69705c],[1,.034,.033,ink]
    ]);
    band([0,-.08,-.175],[.056,-.192,-.184],.023,.022,hide,6);
    band([.056,-.192,-.184],[.15,-.353,-.109],.023,.023,ink,6);
  }
  if(!compact){
    band([-.076,.131,.015],[.076,.131,.015],.018,.023,hide);
    band([0,-.57,-.082],[0,-.518,-.091],.049,.02,metal);
    band([0,-.517,-.075],[0,-.239,-.132],.009,.008,ink);
  }
  const geo=new BufferGeometry();
  geo.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geo.setAttribute('color',new Float32BufferAttribute(colors,3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
