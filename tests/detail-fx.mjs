import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultGraphics,presets,readGraphics} from '../src/graphics/Graphics.ts';

function display(t,touch=false){
  const previous=Object.getOwnPropertyDescriptor(navigator,'maxTouchPoints');
  Object.defineProperty(navigator,'maxTouchPoints',{configurable:true,value:touch?5:0});
  globalThis.matchMedia=()=>({matches:touch});
  t.after(()=>{
    if(previous)Object.defineProperty(navigator,'maxTouchPoints',previous);
    else delete navigator.maxTouchPoints;
    delete globalThis.matchMedia;
  });
}

// FlightSettings stores its graphics object as JSON and restores it through
// readGraphics. Exercise the same boundary without requiring a WebGL context.
function reload(graphics){
  return readGraphics(JSON.parse(JSON.stringify({graphics})).graphics);
}

for(const touch of [true,false]){
  test((touch?'Mobile':'Desktop')+' defaults and pre-upgrade saves keep detail effects off',t=>{
    display(t,touch);
    const defaults=defaultGraphics();
    assert.equal(defaults.preset,touch?'mobile':'high');
    assert.equal(defaults.detailFX,'off');
    assert.equal(reload(defaults).detailFX,'off');
    for(const preset of ['high','balanced','mobile','custom']){
      assert.equal(readGraphics({preset}).detailFX,'off');
    }
    assert.equal(readGraphics({resolution:'full'}).detailFX,'off');
  });
}

test('Detail choices survive changing presets without changing the preset or photo sky',t=>{
  display(t);
  for(const detailFX of ['smaa','contact','off']){
    for(const photoSky of ['on','off']){
      let current={detailFX,photoSky};
      for(const preset of ['high','mobile','balanced','high']){
        current=reload({...current,preset});
        assert.deepEqual(current,{preset,...presets[preset],detailFX,photoSky});
      }
    }
  }
});

test('Disabling post-processing preserves the manual choice for the next enabled frame',t=>{
  display(t);
  for(const detailFX of ['contact','smaa']){
    const custom={preset:'custom',detail:'0.85',shadows:'off',resolution:'full',effects:'off',photoSky:'on',detailFX};
    const suspended=reload(custom);
    assert.deepEqual(suspended,custom);
    assert.deepEqual(reload({...suspended,effects:'grade'}),{...custom,effects:'grade'});
  }
});

test('Malformed detail values fall back to off and leave other settings intact',t=>{
  display(t);
  for(const preset of ['custom','mobile','balanced','high']){
    const saved={preset,detail:'1',effects:'grade',resolution:'full',shadows:'off',photoSky:'on'};
    const expected=readGraphics({...saved,detailFX:'off'});
    for(const invalid of [null,true,false,0,1,{},['smaa'],'on','SMAA','contact ','__proto__','constructor']){
      assert.deepEqual(reload({...saved,detailFX:invalid}),expected);
    }
  }
});
