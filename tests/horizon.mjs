import test from 'node:test';
import assert from 'node:assert/strict';
import {Euler, Quaternion, Vector3} from 'three';
import {FlightPanel} from '../src/entities/FlightPanel.ts';

// Only the attitude dial clips its sky and ground. Record the canvas transform
// inside that clip independently of the dial's placement or texture scale.
function panelProbe(){
  let clipped=false, rotation=0, offset=0;
  const gradient=()=>({addColorStop(){}});
  const ctx={
    createLinearGradient:gradient, createRadialGradient:gradient,
    beginPath(){}, arc(){}, fill(){}, fillRect(){}, fillText(){}, drawImage(){},
    stroke(){}, scale(){}, moveTo(){}, lineTo(){}, save(){},
    clip(){clipped=true; rotation=offset=0;},
    restore(){clipped=false;},
    rotate(angle){if(clipped)rotation+=angle;},
    translate(x,y){if(clipped)offset+=y;},
  };
  return {
    canvas:()=>({getContext:()=>ctx}),
    sky:()=>[Math.sin(rotation),-Math.cos(rotation)],
    offset:()=>offset,
  };
}

const rad=Math.PI/180;
for(const model of ['cessna','spitfire','zero','corsair','mustang','mitchell']){
  test(model+' attitude matches the outside horizon in banked climbs and descents',t=>{
    const probe=panelProbe();
    const original=globalThis.document;
    globalThis.document={createElement:probe.canvas};
    t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original;});
    const panel=new FlightPanel(model);
    t.after(()=>panel.texture.dispose());
    for(const [pitch,bank] of [[0,0],[0,30],[0,-30],[12,45],[-8,-55],[0,90],[0,180]]){
      const q=new Quaternion().setFromEuler(new Euler(pitch*rad,73*rad,-bank*rad,'YXZ'));
      panel.update(q,.6,70,300,bank<0,true,0);
      // Transform world up into the pilot's view, then flip screen Y.
      const up=new Vector3(0,1,0).applyQuaternion(q.clone().invert());
      const length=Math.hypot(up.x,up.y);
      const [x,y]=probe.sky();
      assert.ok(Math.hypot(x-up.x/length,y+up.y/length)<1e-6,'wrong sky direction at bank '+bank);
      assert.ok(Math.abs(probe.offset()-pitch*rad*66)<1e-6,'wrong pitch displacement at pitch '+pitch);
    }
  });
}
