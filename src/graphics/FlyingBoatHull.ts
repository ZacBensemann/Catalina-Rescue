import {BufferGeometry,Float32BufferAttribute,LatheGeometry,Vector2} from 'three';

// Fore to aft: Z, original fuselage radius, chine and keel heights in metres.
// The two bottom sections at the step share a single upper fuselage station.
const stations=[
  [-9.90,.01,.253,.250],
  [-9.40,.76,-.22,-.49],
  [-8.20,1.22,-.46,-1.13],
  [-6.40,1.48,-.73,-1.61],
  [-4.20,1.66,-.90,-1.86],
  [-1.20,1.72,-.98,-1.98],
  [.80,1.72-.12*2/2.6,-.96,-1.94],
  [.80,1.72-.12*2/2.6,-.79,-1.61],
  [1.40,1.60,-.76,-1.53],
  [3.00,1.48,-.62,-1.28],
  [6.20,1.06,-.32,-.73],
  [8.80,.52,-.04,-.20],
  [9.85,.08,.21,.19],
];

// Lateral fraction, drop as a fraction of the topside (0..1) then the
// planing surface (1..2). Each strip has its own linear alloy paint tint.
const sections=[
  [1,0,.88],[.994,.54,.32],[.988,.63,.77],[.968,.93,1],
  [.958,1,.51],[.915,1.065,.84],[.52,1.53,.74],[.055,1.96,.98],[0,2,0]
];

/** Joined upper skin and vertex-coloured chine mesh in aircraft space, nose at -Z. */
export function createFlyingBoatHull(){
  const profile=stations.filter(([z],i)=>z!==stations[i-1]?.[0]);
  // Leave the lower 150 degrees open for the planing hull. Preserve the
  // original 24-segment texture registration across the cockpit and spine.
  const shell=new LatheGeometry(profile.map(([z,r])=>new Vector2(r,z)),14,5*Math.PI/12,14*Math.PI/12);
  shell.rotateX(Math.PI/2).scale(.92,.86,1).translate(0,.26,0);
  const uv=shell.getAttribute('uv'),skin=shell.getAttribute('position');
  for(let i=0;i<uv.count;i++){
    const j=i%profile.length;
    uv.setXY(i,(5+14*uv.getX(i))/24,(j<6?j:j===6?5+2/2.6:j-1)/10);
  }

  const positions:number[]=[],uvs:number[]=[],colors:number[]=[],indices:number[]=[];
  let endFace=false;
  function vertex(x:number,y:number,z:number,u:number,v:number,shade:number){
    positions.push(x,y,z);
    if(endFace)uvs.push(.5+x*.25,.5+y*.25);
    else uvs.push(u,v);
    colors.push(shade*.9,shade*.96,shade);
    return positions.length/3-1;
  }
  function point(row:number,k:number,side:number,shade:number){
    const [z,,chine,keel]=stations[row];
    const j=row<7?row:row-1;
    const [width,depth]=sections[k];
    const y=skin.getY(j);
    const h=depth<=1?y+(chine-y)*depth:chine+(keel-chine)*(depth-1);
    const u=(5/24)*(1-depth*.5);
    return vertex(side*width*skin.getX(j),h,z,side>0?u:1-u,uv.getY(j),shade);
  }
  // Share normals lengthwise but keep the folds sharp across the chine,
  // keel strip and transom. The step closes the two runs without overlap.
  for(const side of [-1,1]){
    const face=(a:number,b:number,c:number)=>side>0?indices.push(a,b,c):indices.push(a,c,b);
    for(let k=0;k<sections.length-1;k++){
      for(const [first,last] of [[0,6],[6,7],[7,stations.length-1]]){
        const step=first===6;
        endFace=step;
        for(let i=first;i<=last;i++){
          const shade=step ? .36 : sections[k][2];
          if(step && k===0 && i===first){
            point(i,k+1,side,shade);
            continue;
          }
          const a=point(i,k,side,shade);
          point(i,k+1,side,shade);
          if(i===first)continue;
          if(!step || k!==0)face(a-2,a,a-1);
          face(a-1,a,a+1);
        }
      }
    }
  }
  // Close the small bow and tail ends, including the upper skin's arc.
  endFace=true;
  for(const row of [0,stations.length-1]){
    const j=row===0?0:profile.length-1;
    const z=stations[row][0];
    const center=vertex(0,.26,z,.5,uv.getY(j),.7);
    const ring:number[]=[];
    for(let i=j;i<skin.count;i+=profile.length){
      ring.push(vertex(skin.getX(i),skin.getY(i),z,uv.getX(i),uv.getY(i),.7));
    }
    for(let k=1;k<sections.length;k++)ring.push(point(row,k,-1,.7));
    for(let k=sections.length-2;k>0;k--)ring.push(point(row,k,1,.7));
    if(row===0)ring.reverse();
    ring.forEach((a,i)=>indices.push(center,a,ring[(i+1)%ring.length]));
  }
  const keel=new BufferGeometry();
  keel.setAttribute('position',new Float32BufferAttribute(positions,3));
  keel.setAttribute('uv',new Float32BufferAttribute(uvs,2));
  keel.setAttribute('color',new Float32BufferAttribute(colors,3));
  keel.setIndex(indices);
  keel.computeVertexNormals();
  return {shell,keel};
}
