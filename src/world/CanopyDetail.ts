import * as THREE from 'three';
import type {PacificMap} from './PacificMaps.ts';

/** One shared, wind-ready crown per biome. All colours modulate the original
 * forest texture and the moisture, light and warmth of the individual site. */
export function canopyDetail(map:PacificMap,base:THREE.InstancedMesh):THREE.Mesh {
  const pine=map==='fjord', cycad=map==='spires', low=map==='coral';
  const pos:number[]=[],uv:number[]=[],color:number[]=[],index:number[]=[];
  const seed=['lagoon','coral','reach','rift','fjord','spires'].indexOf(map)+1;
  const tau=2*Math.PI;
  function point(x:number,y:number,z:number,light:number,warm:number) {
    const id=pos.length/3;
    pos.push(x,y,z);
    uv.push(.57*x+.24*y+.36,.58*z-.32*y+.52);
    color.push(light*(1.01+warm),light,light*(1-warm*.55));
    return id;
  }

  // Closed clumps of leaves support the sprays in profile. Fold each skirt
  // inwards under its sunlit shoulder, cooling the overlap in the shade.
  function clump(cx:number,y:number,cz:number,r:number,ry:number,n:number,angle:number){
    const light=1.06+.52*y;
    const cap=point(cx+.11*r,y+ry,cz,1.22*light,.16);
    const foot=point(cx,y-ry,cz,.25*light,-.18);
    for(let i=0;i<n;i++){
      const a=angle+tau*i/n;
      const w=r*(1+.13*Math.cos(3*a+seed));
      const x=w*Math.cos(a), z=w*Math.sin(a);
      const u=point(cx+.79*x,y+ry*(.55+.17*Math.sin(3*a)),cz+.79*z,light,.12);
      const v=point(cx+x,y-ry*(.2+.15*Math.cos(5*a)),cz+z,.56*light,-.12);
      const next=foot+1+2*((i+1)%n);
      index.push(cap,next,u,u,next,v,next,next+1,v,v,next+1,foot);
    }
  }
  clump(0,-.28,0,.81,.70,8,seed);

  // Each fan is a series of folded blades. Deep valleys between the raised
  // ribs let overlapping layers catch sunlight at quite different angles.
  function fan(cx:number,y:number,cz:number,r:number,rise:number,drop:number,count:number,angle:number){
    for(let i=0;i<count;i++){
      const wave=Math.sin(4.6*i+angle*7+seed);
      const a=angle+(i+.17*wave)*tau/count, dx=Math.cos(a),dz=Math.sin(a);
      const length=r*(1+.16*wave), width=r*(cycad?2.24:3.65)*(1-.15*wave)/count;
      const light=(1.07+.44*y+.16*wave)*(low?1.12:1);
      const warm=(pine ? .02 : .10)+.17*Math.cos(i*2.4+angle)+.12*y;
      const bend=rise+.085*r*wave;
      const blade=(t:number,side:number,h:number,l:number)=>point(
        cx+dx*t*length-dz*side*width,y+h,cz+dz*t*length+dx*side*width,l*light,warm);
      const root=blade(0,0,0,.66);
      const rib=blade(.51,0,bend,1.23);
      const left=blade(.64,1,bend-.16*r,.8);
      const right=blade(.59,-1,bend-.19*r,.68);
      const tip=blade(1,.29*wave,bend-drop+.07*r*Math.cos(3*a),1.06);
      index.push(root,left,rib,root,rib,right,rib,left,tip,rib,tip,right);
    }
  }
  if(pine){
    // Stepped, drooping sprays and a lower companion sapling.
    clump(-.13,.44,.06,.37,.65,5,.4);
    clump(.45,.19,-.29,.25,.46,4,1.1);
    for(let k=0;k<4;k++)
      fan(-.13,.27+k*.26,.06,.91-.174*k,-.22,.35,8-k,.73*k);
    for(let k=0;k<2;k++)fan(.45,.16+k*.35,-.29,.6-.19*k,-.18,.29,6-k,k*.76);
  }else if(cycad){
    // Open rosettes with narrow, upright new growth above the older fans.
    clump(-.08,.33,-.06,.35,.39,5,1.5);
    fan(0,-.09,0,1.02,.15,.42,11,seed);
    fan(-.39,.19,.24,.69,.21,.33,8,1.7);
    fan(.37,.29,-.26,.71,.19,.32,8,2.9);
    fan(-.06,.45,-.09,.79,.31,.34,9,3.3);
    fan(0,.65,0,.51,.41,.16,5,.37);
  }else{
    // Layer broadleaf crowns at different heights, from low coastal scrub
    // to the high, offset branches of the Rift and wind-swept Storm Reach.
    const high=map==='rift', shift=map==='reach' ? .24 : 0;
    const h=low ? .45 : high ? .79 : .63;
    const arm=low ? .54 : .39, fork=high ? .46 : .29;
    clump(-arm+shift,.13,.24,.56,.34,5,1.7);
    clump(arm,.67*fork,-.26,.54,.39,5,2.9);
    clump(shift,h-.25,0,low ? .62 : .51,.42,6,seed);
    fan(0,-.09,0,1.02,.15,.42,8,seed);
    fan(-arm+shift,.22,.24,.68,.24,.33,6,1.7);
    fan(arm,fork,-.26,.65,.24,.32,5,2.9);
    fan(shift,h-.19,-.09,.78,.25,.34,6,3.3);
    fan(shift,h,0,.51,.24,.2,5,.37);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const material=(base.material as THREE.MeshStandardMaterial).clone();
  material.side=THREE.DoubleSide;
  material.vertexColors=true;
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name='canopy';
  return mesh;
}
