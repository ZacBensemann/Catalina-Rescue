import type {BufferGeometry,Material,Mesh} from 'three';

type XYZ=[number,number,number];

/** Aircraft-space fittings using the same material batches as the host airframe. */
export interface ExteriorKit {
  box(size:XYZ,pos:XYZ,material:Material):Mesh;
  rod(a:XYZ,b:XYZ,r:number,material:Material):void;
  part(geometry:BufferGeometry,material:Material,pos:XYZ):Mesh;
  paint:Material;
  trim:Material;
  alloy:Material;
  rubber:Material;
}
