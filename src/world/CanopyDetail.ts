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
    color.push(light*(pine ? .70 : 1.01+warm),light,light*(pine ? 1.53 : 1-warm*.55));
    return id;
  }

  // A dark understorey closes the view through the fronds down to the slope.
  const cap=point(0,pine ? .15 : .41,0,.9,.04);
  const foot=point(0,-.98,0,.23,0);
  for(let i=0;i<8;i++){
    const a=tau*i/8, r=.8+.09*Math.cos(3*a+seed);
    const x=r*Math.cos(a), z=r*Math.sin(a);
    const u=point(.8*x,.18+.11*Math.sin(3*a),.8*z,.76,.04);
    const v=point(x,-.32+.09*Math.cos(5*a),z,.46,.01);
    const next=2+2*((i+1)%8);
    index.push(cap,next,u,u,next,v,next,next+1,v,v,next+1,foot);
  }

  // Each fan is a series of folded blades. Deep valleys between the raised
  // ribs let overlapping layers catch sunlight at quite different angles.
  function fan(cx:number,y:number,cz:number,r:number,rise:number,drop:number,count:number,angle:number){
    for(let i=0;i<count;i++){
      const a=angle+i*tau/count, dx=Math.cos(a),dz=Math.sin(a);
      const wave=Math.sin(4.6*i+angle*7+seed);
      const length=r*(1+.12*wave), width=r*(cycad?2.5:3.65)/count;
      const light=(1.07+.44*y+.16*wave)*(low?1.12:1);
      const warm=.15+.13*Math.cos(i*2.4+angle);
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
    for(let k=0;k<4;k++)
      fan(-.13,.29+k*.28,.06,.91-.174*k,-.22,.35,9-k,.73*k);
    for(let k=0;k<2;k++)fan(.45,.16+k*.35,-.29,.6-.19*k,-.18,.29,8,k*.76);
  }else{
    const high=map==='rift', swept=map==='reach';
    const shift=swept ? .2 : 0;
    const h=low ? .46 : high ? .8 : .65;
    fan(0,-.09,0,1.02,.15,.42,12,seed);
    fan(-.39+shift,.19,.24,.69,.21,.33,9,1.7);
    fan(.37+shift,high ? .46 : .29,-.26,.71,.19,.32,9,2.9);
    fan(-.06+shift,h-.2,-.09,.79,cycad ? .31 : .22,.34,10,3.3);
    fan(shift,h,0,.51,cycad ? .41 : .24,cycad ? .16 : .2,6,.37);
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
