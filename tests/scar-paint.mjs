import assert from 'node:assert/strict';
import test from 'node:test';
import {LinearFilter,LinearMipmapLinearFilter,SRGBColorSpace} from 'three';
import {createScarAtlas} from '../src/graphics/ScarPaint.ts';

test('Battle paint is repeatable straight-alpha sRGB, with four separately sampled cells',()=>{
  const atlas=createScarAtlas(),copy=createScarAtlas();
  try{
    assert.deepEqual([atlas.image.width,atlas.image.height],[256,256]);
    assert.equal(atlas.colorSpace,SRGBColorSpace);
    assert.equal(atlas.flipY,false);
    assert.equal(atlas.premultiplyAlpha,false);
    assert.equal(atlas.generateMipmaps,true);
    assert.equal(atlas.minFilter,LinearMipmapLinearFilter);
    assert.equal(atlas.magFilter,LinearFilter);
    assert.deepEqual(atlas.image.data,copy.image.data);
    assert.notEqual(atlas,copy);
  }finally{atlas.dispose();copy.dispose();}
});

test('Opaque punctures contrast with pale paint, alloy glints stand out on navy and soot fades before cell edges',()=>{
  const atlas=createScarAtlas();
  try{
    const data=atlas.image.data;
    const coverage=[];
    for(let cell=0;cell<4;cell++){
      let holes=0,metal=0,smudge=0,total=0;
      const start=(cell%2)*128+(cell>>1)*128*256;
      for(let v=0;v<128;v++)for(let u=0;u<128;u++){
        const p=4*(start+v*256+u);
        const alpha=data[p+3];
        if(u<8 || u>=120 || v<8 || v>=120)assert.equal(alpha,0);
        if(alpha===255 && data[p+2]<24)holes++;
        if(alpha>=220 && data[p]>170)metal++;
        if(alpha>20 && alpha<135 && data[p]<32)smudge++;
        total+=alpha/255;
      }
      assert.ok(holes>200 && metal>80 && smudge>500);
      coverage.push(total/(128*128));
    }
    assert.ok(coverage.every(value=>value>.03 && value<.16));
    assert.ok(Math.min(...coverage.slice(2))>1.6*Math.max(...coverage.slice(0,2)));
  }finally{atlas.dispose();}
});
