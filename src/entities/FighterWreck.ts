import {BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Mesh, MeshStandardMaterial} from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Common single-engine salvage silhouette. Each site owns a single draw call.
export function createFighterWreck(section:number){
  const parts:BufferGeometry[]=[];
  const side=section===-1?-1:1;
  function burn(g:BufferGeometry,paint:number){
    const vertices=g.getAttribute('position');
    const colors=new Float32Array(vertices.count*3);
    const tint=new Color();
    for(let i=0;i<vertices.count;i++){
      const x=vertices.getX(i),y=vertices.getY(i),z=vertices.getZ(i);
      const noise=Math.sin(8*x+13*y-5*z);
      vertices.setY(i,y+.055*noise);
      tint.setHex(paint).multiplyScalar(.73+.2*noise-.28*Math.cos(z+2)).toArray(colors,i*3);
    }
    g.setAttribute('color',new BufferAttribute(colors,3));
    g.computeVertexNormals();
    parts.push(g);
  }
  function panel(w:number,h:number,d:number,x:number,y:number,z:number,roll:number,yaw:number,paint:number){
    burn(new BoxGeometry(w,h,d).rotateZ(roll).rotateY(yaw).translate(x,y,z),paint);
  }
  // Crushed cowling, tapering fuselage, exposed cockpit frame and bent prop.
  burn(new CylinderGeometry(.32,.78,5.6,9).rotateX(1.42).translate(0,.49,-.5),0x43474a);
  burn(new CylinderGeometry(.79,.68,.75,9).rotateX(1.42).translate(0,.12,-3.56),0x292522);
  panel(.12,2.4,.14,.15,.21,-4.01,.64,0,0x685543);
  for(const x of [-.41,.41])panel(.08,.47,1.38,x,1.09,-.39,-side*.4,.08,0x796758);
  panel(5.8,.22,1.8,-side*2.55,.28,-.9,-side*.065,.06,0x51595a);
  panel(1.8,.22,2,side*.99,.31,-1,-side*.14,0,0x332d29);
  for(let i=0;i<4;i++)panel(1,.1,.08,side*2,.21,-1.72+.46*i,side*(i-1)*.22,.15*i,0x978372);
  panel(3.35,.19,1.45,side*4.12,.61,.7,side*.37,-side*.62,0x4e504e);
  const tail=section===2?side*1.8:0;
  panel(.52,.62,2.42,tail,.68,3.23,.1,tail*.33,0x42454a);
  panel(3.6,.15,.98,tail,.64,3.98,side*.25,tail*.33,0x616262);
  panel(.15,1.42,1.04,tail-.36*side,1.24,3.82,.53*side,tail*.33,0x484246);
  const geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  const wreck=new Mesh(geometry,new MeshStandardMaterial({vertexColors:true,roughness:.9,metalness:.14}));
  wreck.name='Fighter salvage';
  return wreck;
}
