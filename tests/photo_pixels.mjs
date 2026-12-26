import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DataUtils,HalfFloatType} from 'three';
// Three r172 exposes the Radiance HDR loader under its RGBE name.
import {RGBELoader as HDRLoader} from 'three/addons/loaders/RGBELoader.js';
import {preparePhoto,downsamplePhoto} from '../src/graphics/PhotoPixels.ts';

const decode=DataUtils.fromHalfFloat,encode=DataUtils.toHalfFloat;

test('reflection reduction averages linear 2×2 samples without a second white balance or row flip',()=>{
  const data=new Uint16Array(4*4*4);
  for(let i=0;i<16;i++)data.set([encode(i),encode(2*i),encode(.25),encode(1)],4*i);
  const original=data.slice();
  const reduced=downsamplePhoto(data,4,4);
  assert.deepEqual(Array.from(reduced,decode),[2.5,4.5,10.5,12.5].flatMap(v=>[v,2*v,.25,1]));
  assert.deepEqual(data,original);
  assert.throws(()=>preparePhoto(data,3,4),RangeError);
  assert.throws(()=>preparePhoto(data.subarray(4),4,4),RangeError);
});

test('hot pixels roll off smoothly without clipping the sky or leaking beach colours below the horizon',()=>{
  const width=8,height=100;
  const data=new Uint16Array(width*height*4);
  for(let i=0;i<width*height;i++){
    const v=[1,4,40,4000][(i%width)>>1];
    data.set([encode(v),encode(v/2),encode(v/4),encode(1)],4*i);
  }
  const pixels=preparePhoto(data,width,height);
  const row=(y,x,c=0)=>decode(pixels[(y*4+x)*4+c]);
  for(let x=1;x<4;x++){
    assert.ok(row(0,x)>row(0,x-1) && row(0,x)<24);
    assert.ok(Math.abs(row(0,x,1)/row(0,x)-row(0,0,1)/row(0,0))<.002);
    assert.equal(row(49,x),row(49,0));
  }
  assert.ok(row(25,0)<row(24,0) && row(25,0)>row(26,0));
  assert.ok(row(49,0,2)>row(49,0,1) && row(49,0,1)>row(49,0));
});

test('Noordhoek HDR retains its sun bearing and marine diffuse energy at both output resolutions',()=>{
  const bytes=readFileSync(new URL('../public/lighting/noordhoek_sunset_4k.hdr',import.meta.url));
  const image=new HDRLoader().setDataType(HalfFloatType).parse(
    bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength));
  assert.deepEqual([image.width,image.height],[4096,2048]);
  assert.ok(image.data instanceof Uint16Array);
  let data=image.data;
  for(const [width,height,process] of [[2048,1024,preparePhoto],[1024,512,downsamplePhoto]]){
    data=process(data,width*2,height*2);
    assert.ok(data instanceof Uint16Array);
    assert.equal(data.length,width*height*4);
    let r=0,g=0,b=0,total=0,peak=0,sunX=0,sunY=0;
    for(let y=0,i=0;y<height;y++){
      // Weight each latitude by its share of the sphere.
      const weight=Math.sin((y+.5)*Math.PI/height);
      total+=weight*width;
      for(let x=0;x<width;x++,i+=4){
        const red=decode(data[i]),green=decode(data[i+1]),blue=decode(data[i+2]);
        r+=red*weight;g+=green*weight;b+=blue*weight;
        if(data[i+3]!==0x3c00 || Math.min(red,green,blue)<0 || Math.max(red,green,blue)>24)
          assert.fail('Invalid output at '+x+','+y);
        const intensity=red+green+blue;
        if(intensity>peak){peak=intensity;sunX=x;sunY=y;}
      }
    }
    assert.ok(peak>48,'HDR disc should survive both filters');
    assert.ok(Math.abs((sunX+.5)*360/width-180-36.18)<.6);
    assert.ok(Math.abs(90-(sunY+.5)*180/height-4.09)<.6);
    for(const [actual,target] of [[r,.27],[g,.487],[b,.65]])
      assert.ok(Math.abs(actual/total-target)<.005);
  }
});
