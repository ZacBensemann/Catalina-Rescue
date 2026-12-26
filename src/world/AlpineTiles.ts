import * as T from 'three';

const side=100, pitch=side+1, width=601, spacing=80, half=side*spacing/2;

// PlaneGeometry's diagonal is the same one used by the flight height query.
// Shore blocks keep the original triangles at every distance. Each adjacent
// coarse block stitches to them and to the tile perimeter at unit intervals.
function topology(p:Float32Array,stride:number,faces:Uint16Array,upper?:Uint8Array){
  const count=side/stride, blocks=new Uint8Array(count*count);
  let used=0;
  const full=1,coarse=2;
  if(stride>1){
    for(let j=0;j<count;j++)for(let i=0;i<count;i++){
      let land=false,lake=false;
      const start=(j*pitch+i)*stride;
      for(let z=0;z<=stride;z++)for(let x=0;x<=stride;x++){
        const k=start+z*pitch+x;
        if(p[3*k+1]>0 && !upper?.[k])land=true;
        else lake=true;
      }
      blocks[j*count+i]=land ? (lake?full:coarse) : 0;
    }
  }
  function face(a:number,b:number,c:number){
    if(upper?.[a] && upper[b] && upper[c])return;
    faces[used++]=a;faces[used++]=b;faces[used++]=c;
  }
  function fan(center:number,start:number,direction:number,split:boolean){
    const step=split?1:stride;
    for(let k=0;k<stride;k+=step){
      const a=start+direction*k;
      face(center,a,a+direction*step);
    }
  }
  for(let j=0;j<count;j++)for(let i=0;i<count;i++){
    const slot=j*count+i;
    const type=stride===1?full:blocks[slot];
    if(!type)continue;
    const nw=(j*pitch+i)*stride;
    if(type===full){
      for(let z=0;z<stride;z++)for(let x=0;x<stride;x++){
        const a=nw+z*pitch+x;
        if(p[a*3+1]>0 || p[(a+pitch)*3+1]>0 || p[(a+1)*3+1]>0)face(a,a+pitch,a+1);
        if(p[(a+pitch)*3+1]>0 || p[(a+pitch+1)*3+1]>0 || p[(a+1)*3+1]>0)face(a+pitch,a+pitch+1,a+1);
      }
      continue;
    }
    const ne=nw+stride,sw=nw+stride*pitch,se=sw+stride;
    const west=i===0||blocks[slot-1]===full;
    const south=j===count-1||blocks[slot+count]===full;
    const east=i===count-1||blocks[slot+1]===full;
    const north=j===0||blocks[slot-count]===full;
    if(west||south||east||north){
      const center=(nw+se)/2;
      fan(center,nw,pitch,west);
      fan(center,sw,1,south);
      fan(center,se,-pitch,east);
      fan(center,ne,-1,north);
    }else{
      face(nw,sw,ne);
      face(sw,se,ne);
    }
  }
  return new T.BufferAttribute(faces.slice(0,used),1);
}

export function createAlpineTiles(scene:T.Scene,grid:Float32Array,colors:Float32Array,
    mat:T.MeshStandardMaterial,detailed:boolean,upperLake?:(grid:Float32Array,k:number)=>boolean):(x:number,z:number)=>void{
  const tiles:{x:number,z:number,levels:T.Mesh[],level:number}[]=[];
  const slope=new T.Vector3();
  const faces=new Uint16Array(side*side*6);
  const upper=upperLake?new Uint8Array(pitch*pitch):undefined;
  const strides=detailed?[1,2,4]:[1,4,10];
  for(let row=0;row<800;row+=side)for(let col=0;col<600;col+=side){
    const vertices=pitch*pitch;
    const pos=new Float32Array(vertices*3),rgb=new Float32Array(vertices*3);
    const normals=new Float32Array(vertices*3),uv=new Float32Array(vertices*2);
    for(let j=0;j<=side;j++)for(let i=0;i<=side;i++){
      const x=col+i,z=row+j,k=x+z*width,a=j*pitch+i;
      if(upper && upperLake)upper[a]=Number(upperLake(grid,k));
      pos[a*3]=i*spacing-half;pos[a*3+1]=grid[k];pos[a*3+2]=j*spacing-half;
      uv[a*2]=i/side;uv[a*2+1]=1-j/side;
      for(let c=0;c<3;c++)rgb[a*3+c]=colors[k*3+c];
      slope.set(grid[x?k-1:k]-grid[x<600?k+1:k],2*spacing,
        grid[z?k-width:k]-grid[z<800?k+width:k]).normalize().toArray(normals,a*3);
    }
    const position=new T.BufferAttribute(pos,3),normal=new T.BufferAttribute(normals,3);
    const tint=new T.BufferAttribute(rgb,3),tex=new T.BufferAttribute(uv,2);
    const x=col*spacing-24000+half,z=row*spacing-40000+half;
    const levels:T.Mesh[]=[];
    for(const stride of strides){
      const index=topology(pos,stride,faces,upper);
      if(!index.count)break;
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',position).setAttribute('normal',normal)
        .setAttribute('color',tint).setAttribute('uv',tex).setIndex(index);
      if(!levels.length){
        geo.computeBoundingBox();
        geo.computeBoundingSphere();
      }else{
        geo.boundingBox=levels[0].geometry.boundingBox!.clone();
        geo.boundingSphere=levels[0].geometry.boundingSphere!.clone();
      }
      // Keep even hidden levels in the scene for the regular disposal pass.
      const mesh=new T.Mesh(geo,mat);
      mesh.position.set(x,0,z);
      mesh.name='Alpine terrain · '+stride*spacing+' m';
      mesh.receiveShadow=true;
      mesh.visible=false;
      scene.add(mesh);
      levels.push(mesh);
    }
    if(levels.length)tiles.push({x,z,levels,level:-1});
  }
  // Distance to the nearest edge preserves full detail on both sides of a
  // crossing. A small hysteresis band avoids churn when circling a threshold.
  const near=detailed?4600:2500,mid=detailed?12000:9000;
  function update(x:number,z:number){
    for(let i=0;i<tiles.length;i++){
      const tile=tiles[i],old=tile.level;
      const dx=Math.max(0,Math.abs(x-tile.x)-half),dz=Math.max(0,Math.abs(z-tile.z)-half);
      const d2=dx*dx+dz*dz;
      const a=near+(old===0?240:0),b=mid+(old===1?400:0);
      const next=d2<=a*a?0:d2<=b*b?1:2;
      if(old===next)continue;
      if(old>=0)tile.levels[old].visible=false;
      tile.levels[next].visible=true;
      tile.level=next;
    }
  }
  update(0,0);
  return update;
}
