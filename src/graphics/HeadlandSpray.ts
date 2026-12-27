import type {BufferAttribute} from 'three';
import {breakingSpray} from './ArchSpray.ts';

type Grid={x:number,z:number,size:number,segs:number,pos:BufferAttribute};
type Site={x:number,z:number,nx:number,nz:number,score:number};

// Keep a few exposed lips per island. The final de-spiked island grid
// defines the shore, including narrow channels and irregular headlands.
export function headlandSpray(grids:Grid[],height:(x:number,z:number)=>number){
  const positions:number[]=[],jets:number[]=[];
  let seed=3962;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(const grid of grids){
    const {pos,segs}=grid;
    const sectors=Math.min(32,Math.ceil(10+grid.size/130));
    const sites=new Array<Site|undefined>(sectors);
    function edge(a:number,b:number){
      const ha=pos.getY(a),hb=pos.getY(b);
      if((ha>0)===(hb>0))return;
      const t=ha/(ha-hb);
      const dx=pos.getX(a)*(1-t)+pos.getX(b)*t;
      const dz=pos.getZ(a)*(1-t)+pos.getZ(b)*t;
      const x=grid.x+dx,z=grid.z+dz;
      // Exclude submerged seams under an overlapping island, inland
      // pools, and low sand flats. Aim the jet down the local slope.
      if(Math.abs(height(x,z))>.02)return;
      const sx=height(x-3,z)-height(x+3,z),sz=height(x,z-3)-height(x,z+3);
      const slope=Math.hypot(sx,sz);
      if(slope<1.3)return;
      const nx=sx/slope,nz=sz/slope;
      const outward=nx*dx+nz*dz;
      if(outward<.18*grid.size)return;
      const rise=height(x-12*nx,z-12*nz);
      if(rise<2.5)return;
      const sector=Math.floor((.5+Math.atan2(dz,dx)/(2*Math.PI))*sectors)%sectors;
      const score=outward/grid.size+Math.min(1,rise/20)+Math.min(1,slope/7);
      if((sites[sector]?.score??0)>=score)return;
      for(const d of [3,8,15,24,39,70,110]){
        if(height(x+nx*d,z+nz*d)>=0)return;
        if(d<=24 && (height(x+nx*d+nz*d*.45,z+nz*d-nx*d*.45)>=0 ||
          height(x+nx*d-nz*d*.45,z+nz*d+nx*d*.45)>=0))return;
      }
      sites[sector]={x,z,nx,nz,score};
    }
    for(let i=0;i<pos.count;i++){
      if(i%(segs+1)<segs)edge(i,i+1);
      if(i<segs*(segs+1))edge(i,i+segs+1);
    }
    // Stagger individual droplets at each contact, with more spray
    // against steep cliffs. The shared shader supplies the swell clock.
    for(const site of sites){
      if(!site)continue;
      const {x,z,nx,nz,score}=site;
      const count=4+Math.floor(score*4);
      for(let i=0;i<count;i++){
        positions.push(x,0,z);
        jets.push(nx,nz,(i+random())/count,random());
      }
    }
  }
  if(positions.length)return breakingSpray(positions,jets,'Pacific headland spray');
}
