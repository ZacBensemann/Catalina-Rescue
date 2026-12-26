import type {CabinKit} from './CabinKit.ts';

// Pilot at (0, 1.02, 1.14). Keep the reflector clear between its two
// uprights and all new fittings above the instrument bezels.
export function spitfireCabin({box,rod}:CabinKit){
  const enamel=0x263b34,green=0x688673,graphite=0x202623,black=0x0b1215;
  const steel=0x9fa9a5,brass=0xc2914b,ivory=0xeadfb7,red=0xad2e20;

  // Glazing channels on the inboard faces of the sloping armour posts.
  // Follow the existing windscreen, offset along its rear-facing normal.
  for(const side of [-1,1]){
    const post=(t:number,depth:number):[number,number,number]=>[
      side*(.277-.023*t),.89467+.27733*t-.589*depth,.482+.202*t+.808*depth
    ];
    rod(post(.07,.012),post(.97,.012),.004,enamel);
    for(const t of [.14,.54,.88]){
      rod(post(t-.02,0),post(t+.02,0),.0155,green);
      rod(post(t,.014),post(t,.018),.005,steel);
      const [x,y,z]=post(t,.0184);
      box(x,y,z,.006,.0012,.0012,graphite);
    }

    // Worn saddle stitches on the padded coaming between its strap bands.
    for(let i=0;i<8;i++)box(side*(.224+.020*i),.890,.5258,.011,.0015,.0015,0xb18c63);
  }

  // A blackened range drum with an engraved brass bezel, alternating
  // scale marks and a fixed index. The left edge keys into the sight base.
  const x=.126,y=.919;
  box(x,.914,.466,.078,.064,.042,enamel);
  box(x,.914,.488,.071,.061,.005,graphite);
  rod([x,y,.490],[x,y,.498],.029,steel);
  rod([x,y,.498],[x,y,.501],.026,brass);
  rod([x,y,.501],[x,y,.504],.024,black);
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6;
    box(x+.019*Math.sin(a),y+.019*Math.cos(a),.5046,
      i%6===3?.007:.0025,i%6===0?.007:.0025,.0014,i===2?red:ivory);
  }
  rod([x,y,.505],[x-.012,y+.010,.505],.0016,ivory);
  rod([x,y,.504],[x,y,.509],.005,brass);
  box(x,.946,.501,.004,.009,.005,ivory);

  // Opposite the drum, a guarded red paddle with a cross-pin, folded
  // steel ears, and a short insulated lead back into the coaming.
  box(-.127,.911,.466,.078,.055,.042,green);
  box(-.127,.911,.490,.070,.049,.008,graphite);
  box(-.127,.908,.495,.033,.034,.003,black);
  for(const s of [-1,1]){
    box(-.127+s*.018,.911,.504,.004,.033,.022,steel);
    box(-.127+s*.018,.925,.516,.005,.007,.008,brass);
    for(const v of [-1,1])box(-.127+s*.029,.911+v*.019,.495,.004,.004,.003,steel);
  }
  rod([-.150,.918,.512],[-.104,.918,.512],.004,brass);
  box(-.127,.911,.512,.027,.021,.009,red);
  box(-.127,.903,.517,.028,.006,.005,0xe75531);
  box(-.127,.911,.517,.016,.003,.001,ivory);
  rod([-.166,.908,.470],[-.186,.908,.470],.006,brass);
  rod([-.186,.908,.470],[-.194,.882,.507],.004,black);
}
