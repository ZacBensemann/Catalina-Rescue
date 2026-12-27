import { BufferAttribute, type BufferGeometry, type Mesh } from 'three';

// Build once per loft, before mirroring the same geometry onto the port side.
// Each span station has its own hinge centre, following taper and dihedral.
// The two relative targets are the sin(theta) and (cos(theta) - 1) terms
// of a rotation in YZ. They preserve the chord throughout control travel.
export function hingeAirfoil(geometry:BufferGeometry, elevator=false) {
  const {position,normal}=geometry.attributes;
  const stride=25; // 24 segments with duplicated seam
  const hinge=elevator?1:2; // 63% and 75% chord
  const stations=position.count/stride;
  const terms=elevator?2:4; // elevator, or aileron and landing flap
  const buffers=()=>Array.from({length:terms},()=>new BufferAttribute(new Float32Array(position.count*3),3));
  const points=buffers(), directions=buffers();
  for(let row=0;row<stations;row++){
    const span=row/(stations-1);
    if(span<.15 || span>.94)continue;
    const offset=row*stride,top=offset+hinge,bottom=offset+12-hinge;
    const y=(position.getY(top)+position.getY(bottom))*.5;
    const z=position.getZ(top);
    // Leave a narrow fixed rib between the inboard and outboard surfaces.
    if(!elevator && row===Math.round((stations-1)*.55))continue;
    const k=elevator || span>.55?0:2;
    for(let i=top+1;i<bottom;i++){
      const dy=position.getY(i)-y,dz=position.getZ(i)-z;
      points[k].setXYZ(i,0,-dz,dy);
      points[k+1].setXYZ(i,0,dy,dz);
      const ny=normal.getY(i),nz=normal.getZ(i);
      directions[k].setXYZ(i,0,-nz,ny);
      directions[k+1].setXYZ(i,0,ny,nz);
    }
  }
  geometry.morphTargetsRelative=true;
  geometry.morphAttributes.position=points;
  geometry.morphAttributes.normal=directions;
}

export function deflectAirfoil(mesh:Mesh,angle:number,term=0) {
  const weights=mesh.morphTargetInfluences!;
  weights[term]=Math.sin(angle);
  weights[term+1]=Math.cos(angle)-1;
}
