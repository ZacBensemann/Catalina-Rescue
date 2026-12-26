import {BufferGeometry,Float32BufferAttribute,SphereGeometry,CylinderGeometry} from 'three';
import type {ExteriorKit} from './ExteriorKit.ts';

// The fillet flares across the trailing edge and then blends into the
// tapered aft fuselage. A rolled outer lip closes it when viewed from below.
// Stations are z, upper attachment x/y, outer lip x/y and lower attachment y.
const roots=[
  [-1.48,.42,.02,.56,-.11,-.24],
  [-1.19,.48,.16,.73,-.004,-.31],
  [-.63,.49,.21,.82,.036,-.33],
  [-.04,.49,.19,.91,-.004,-.29],
  [.47,.47,.16,1.02,-.056,-.25],
  [.82,.45,.13,1.08,-.145,-.23],
  [1.13,.43,.10,.77,-.126,-.21],
  [1.52,.40,.06,.53,-.098,-.18],
  [1.85,.38,.01,.41,-.07,-.14]
];

function fillet(side:number){
  const xyz:number[]=[],uv:number[]=[],faces:number[]=[];
  for(const [i,[z,x,top,width,lip,base]] of roots.entries()){
    const dx=width-x,dy=top-lip;
    const section=[
      [x,top],[x+dx*.2,top-dy*.57],[x+dx*.52,top-dy*.89],
      [width,lip],[width-.012,lip-.025],[x+dx*.45,base+.4*(lip-base)],[x-.06,base]
    ];
    for(let k=0;k<section.length;k++){
      const a=xyz.length/3,b=a-section.length;
      xyz.push(side*section[k][0],section[k][1],z);
      uv.push(k/6,i/(roots.length-1));
      if(!i || !k)continue;
      if(side>0)faces.push(b-1,a-1,a,b-1,a,b);
      else faces.push(b-1,a,a-1,b-1,b,a);
    }
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(xyz,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setIndex(faces);
  geometry.computeVertexNormals();
  return geometry;
}

export function spitfireExterior(kit:ExteriorKit){
  const {part,rod,box,paint,trim,alloy,rubber}=kit;
  for(const s of [-1,1]){
    part(fillet(s),paint,[0,0,0]);

    // Merlin rocker covers above the six individual exhaust stacks.
    const cover=new SphereGeometry(1,12,6).scale(.112,.096,.974);
    part(cover,paint,[s*.313,.593,-2.021]).rotation.z=-s*.56;

    // Narrow C-wing cannon feed covers. Pinch the aft half into the upper
    // surface, keeping the fairing just inboard of the painted roundels.
    const blister=new SphereGeometry(1,12,7);
    const p=blister.attributes.position;
    for(let i=0;i<p.count;i++){
      const z=p.getZ(i),x=p.getX(i)*.164*(1-.33*z);
      p.setXYZ(i,x,.105*p.getY(i)-.043*z+s*x*.057,.608*z);
    }
    blister.computeVertexNormals();
    part(blister,paint,[s*2.34,.094,-.29]);

    // The existing long Hispano barrel seats in a tapered fairing. The
    // adjacent unused cannon position carries a short, rounded blank.
    const collar=new CylinderGeometry(.104,.06,.36,10).rotateX(Math.PI/2);
    part(collar,paint,[s*2.34,-.04,-1.425]);
    rod([s*2.61,-.012,-1.29],[s*2.61,-.012,-1.54],.068,paint);
    part(new SphereGeometry(.067,8,5),paint,[s*2.61,-.012,-1.54]);

    // Outboard ports follow the leading edge of the same elliptical loft
    // as the main panel, including its dihedral and nose-down camber.
    for(const span of [3.35,3.99]){
      const t=span/5.62,scale=Math.sqrt(1-.999*t*t);
      const y=-.23+.47*t+2.45*scale*.0116;
      const z=-.45+2.45*(.07*t-.47*scale);
      rod([s*span,y,z+.066],[s*span,y,z-.01],.045,trim);
      rod([s*span,y,z-.01],[s*span,y,z-.016],.029,rubber);
    }
    // Twin shoes land on the crown of the forward windscreen hoop.
    rod([s*.085,1.269,.68],[s*.05,1.366,.653],.014,trim);
  }

  // The polished inset faces aft, above the pilot's forward sight line.
  box([.142,.024,.052],[0,1.358,.65],trim);
  part(new SphereGeometry(1,14,7).scale(.139,.083,.041),trim,[0,1.414,.646]);
  part(new SphereGeometry(1,14,6).scale(.119,.065,.014),alloy,[0,1.414,.678]);
}
