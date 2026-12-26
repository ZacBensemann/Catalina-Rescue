import type {CabinKit} from './CabinKit.ts';

/** C172 fittings, batched with the interior. Keep the windscreen centre and
 * the full sweep of the five live instruments clear from the left seat. */
export function trainerCabin({box,rod}:CabinKit) {
  const hide=0x74442c, seam=0xd9ae76, nickel=0xb6b9ae, rubber=0x192327;
  const paper=0xffebb7, ink=0x374657, orange=0xd46329;
  for(const s of [-1,1]){
    // Follow the rake of LandPlane's painted A-post. Two cinch straps
    // retain the headliner cable against the cabin side of the tube.
    const post=(t:number,cable=false):[number,number,number]=>[
      s*(.54-.02*t-(cable?.025:0)),.51+.73*t,-1.02+.44*t+(cable?.028:0)
    ];
    rod(post(.345,true),post(.935,true),.005,rubber);
    for(const t of [.39,.79]){
      rod(post(t),post(t+.055),.043,hide);
      rod(post(t+.007),post(t+.013),.0435,seam);
      rod(post(t+.042),post(t+.048),.0435,seam);
      const [x,y,z]=post(t+.027,true);
      box(x,y,z+.009,.022,.022,.009,nickel);
      box(x,y,z+.014,.012,.004,.002,rubber);
    }

    // Carry the padded trim aft to the seat back, below the window latch.
    box(s*.473,.482,.018,.028,.115,.743,hide);
    box(s*.458,.517,.018,.004,.008,.739,seam);
    box(s*.442,.486,-.061,.041,.024,.264,rubber);
    box(s*.441,.500,-.061,.044,.009,.265,0xb98052);

    // Bound leather visor panels over the original light-coloured backing.
    const x=s*.267;
    box(x,1.163,-.563,.254,.061,.004,hide);
    for(const h of [1.138,1.188])box(x,h,-.560,.243,.002,.002,seam);
    for(const d of [-.121,.121])box(x+d,1.163,-.560,.002,.049,.002,seam);
    box(x,1.139,-.558,.048,.011,.005,rubber);
    box(x,1.14,-.555,.029,.002,.002,nickel);
  }

  // A folded reference card under a spring clip on the pilot's visor.
  // Keep the two columns and colour tabs legible as shapes at phone scale.
  box(-.214,1.165,-.558,.111,.048,.003,paper);
  box(-.214,1.165,-.556,.002,.046,.001,0xc4aa83);
  for(const x of [-.24,-.188]){
    box(x,1.181,-.556,.042,.005,.001,x<-.2?ink:orange);
    for(let i=0;i<4;i++){
      const w=i===3?.021:.033;
      box(x-.016+w/2,1.173-i*.007,-.556,w,.002,.001,ink);
      box(x-.02,1.173-i*.007,-.556,.003,.003,.001,orange);
    }
  }
  box(-.214,1.187,-.554,.018,.014,.005,rubber);
  box(-.214,1.188,-.550,.012,.009,.003,nickel);

  // Toggle collars and colour-coded insulating caps on the lower panel.
  for(let i=-2;i<=2;i++){
    const x=1.02*(-.292+i*.039),y=.623-.34*.39;
    rod([x,y,-.909],[x,y,-.906],.012,nickel);
    const sign=i===1?-1:1;
    rod([x,y+sign*.009,-.891],[x,y+sign*.013,-.882],.0055,
      i===-2?0xba3221:i===-1?orange:paper);
  }
}
