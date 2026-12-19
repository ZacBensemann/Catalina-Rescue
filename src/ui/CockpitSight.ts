import {Matrix3, type Matrix4} from 'three';
import type {MissionConfig} from '../types';

// Instrument face and its padded rim in aircraft-local metres (LandPlane.buildCabin,
// Mitchell.buildCabin and Catalina's curved dashboard). All four fighters share a panel.
const fighter = {halfWidth:.48, top:.92, bottom:.45, z:.46};
const trainer = {halfWidth:.55, top:.835, bottom:.35, z:-.92};
const bomber = {halfWidth:.84, top:1.11, bottom:.64, z:-4.192};
const boat = {halfWidth:.88, top:1.62, bottom:.84, z:-5.108};

export class CockpitSight {
  private readonly inverse = new Matrix3();
  private readonly edges = new Float64Array(12);
  private active = false;

  update(model:MissionConfig['model'], view:Matrix4|undefined, width:number, height:number) {
    this.active = false;
    if (!view || width<=0 || height<=0) return;
    const {halfWidth,top,bottom,z} = model==='cessna' ? trainer : model==='mitchell' ? bomber
      : !model || model==='catalina' ? boat : fighter;
    // Restrict the aircraft-to-clip transform to the panel plane. Inverting this
    // map keeps the edges valid even if a head turn puts a corner behind the eye.
    const m=view.elements;
    const a=this.inverse.set(
      m[0],m[4],m[8]*z+m[12],
      m[1],m[5],m[9]*z+m[13],
      m[3],m[7],m[11]*z+m[15]
    ).invert().elements;
    if (!a[0] && !a[1] && !a[2]) return;
    for (let i=0;i<4;i++) {
      const axis=i<2 ? 0 : 1;
      const sign=i%2 ? -1 : 1;
      const limit=i<2 ? halfWidth : i===2 ? -bottom : top;
      const x=sign*a[axis]+limit*a[2], y=sign*a[axis+3]+limit*a[5];
      // Inward-facing half planes, evaluated in CSS pixels with the origin at top left.
      this.edges[3*i]=2*x/width;
      this.edges[3*i+1]=-2*y/height;
      this.edges[3*i+2]=sign*a[axis+6]+limit*a[8]-x+y;
    }
    this.active=true;
  }

  // The marker is above its anchor (translateY(-155%)). Include both its
  // footprint and the actual target, so a hidden enemy never gets a range tag.
  hidesMarker(x:number,y:number,halfWidth=22) {
    return this.intersects(x,y,x,y-34,halfWidth,1);
  }

  hidesPip(x:number,y:number) {
    return this.intersects(x,y,x,y,11,11);
  }

  intersects(x:number,y:number,endX:number,endY:number,padX=2,padY=2) {
    if (!this.active) return false;
    let enter=0, exit=1;
    for(let i=0;i<12;i+=3) {
      const a=this.edges[i], b=this.edges[i+1];
      const start=a*x+b*y+this.edges[i+2]+Math.abs(a)*padX+Math.abs(b)*padY;
      const delta=a*(endX-x)+b*(endY-y);
      if (delta>0) enter=Math.max(enter,-start/delta);
      else if (delta<0) exit=Math.min(exit,-start/delta);
      else if (start<0) return false;
      if (enter>exit) return false;
    }
    return true;
  }
}
