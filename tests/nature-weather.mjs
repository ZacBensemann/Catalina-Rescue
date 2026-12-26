import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Scene,Vector3} from 'three';
import {WeatherSystem} from '../src/physics/WeatherSystem.ts';
import {CloudField} from '../src/physics/CloudField.ts';
import {NatureWeather} from '../src/graphics/NatureWeather.ts';

const storm=new WeatherSystem('tropical_squall').getState();
const clear=new WeatherSystem('golden_clear').getState();
const gulf=new Vector3(0,355,570);
const eye=new Vector3(0,355,0);
const sample=(f,t,p=gulf,w=storm,wind=new Vector3())=>f.sample(t,p,w,wind);

test('Crossing the eyewall increases rain, obscures the horizon and pushes the plane tangentially',()=>{
  const f=new CloudField({hurricane:true});
  const state={...storm};
  const wind=new Vector3(8,2,0);
  const centre=sample(f,5,eye,state,wind);
  assert.equal(centre.rainIntensity,0);
  assert.equal(f.immersion,0);
  assert.ok(wind.length()<2);
  const wall=sample(f,5,gulf,state,wind.set(0,0,0));
  assert.equal(f.wall,1);
  assert.ok(f.immersion>.8 && wall.visibilityFog>centre.visibilityFog*10);
  assert.ok(wind.x<-6 && wall.rainIntensity>.95);
  const opposite=sample(f,5,new Vector3(0,355,-570),state,wind.set(0,0,0));
  assert.ok(wind.x>6 && opposite.windSpeedKnots>0);
  assert.deepEqual(state,storm);
  const high=sample(f,5,new Vector3(0,2500,570),state);
  assert.equal(high.rainIntensity,0);
  assert.equal(f.immersion,0);
});

test('Cloud movement and density are seed and clock based, including late joins and cloud-base choice',()=>{
  const options={hurricane:false,seed:42,cloudBase:410};
  const host=new CloudField(options),guest=new CloudField(options);
  const start=host.cells[24].x;
  for(let i=0;i<=120;i++)sample(host,i/10,eye);
  sample(guest,12,eye);
  assert.deepEqual(guest.cells,host.cells);
  assert.ok(Math.abs(start-host.cells[24].x)>70);
  const c=host.cells[24];
  assert.ok(c.base>=410 && c.base<=490);
  const below=sample(host,12,new Vector3(c.x,200,c.z));
  assert.equal(host.immersion,0);
  const inCloud=sample(host,12,new Vector3(c.x,c.base+c.height*.38,c.z));
  assert.ok(host.immersion>.8 && inCloud.visibilityFog>below.visibilityFog*3);
  const calm=new Vector3();
  sample(host,12,new Vector3(c.x,c.base+c.height*.38,c.z),{...storm,windSpeedKnots:0},calm);
  assert.equal(calm.length(),0);
});

test('Brief transits and pause do not ice the engines, sustained exposure does, clear air thaws them',()=>{
  for(const fps of [30,60,120]){
    const f=new CloudField({hurricane:true});
    for(let i=0;i<=fps*9;i++)sample(f,i/fps);
    for(let i=0;i<300;i++)sample(f,9);
    assert.equal(f.icing,0);
    for(let i=9*fps+1;i<=fps*35;i++)sample(f,i/fps);
    assert.ok(f.icing>.50 && f.icing<.52);
    for(let i=35*fps+1;i<=fps*65;i++)sample(f,i/fps);
    assert.equal(f.icing,1);
    for(let i=65*fps+1;i<=fps*93;i++)sample(f,i/fps,eye);
    assert.equal(f.icing,0);
  }
});

test('One reusable cloud batch and lightning ribbon, one clap per strike, no leaked scene nodes',()=>{
  const scene=new Scene(),cam=new PerspectiveCamera();
  const strikes=[];
  const field=new NatureWeather(scene,{hurricane:true,seed:42,thunder:(...v)=>strikes.push(v)});
  cam.position.set(0,365,1600);
  cam.updateMatrixWorld();
  const wind=new Vector3();
  for(let i=0;i<30*30;i++)field.update(i/30,cam.position,storm,wind.set(0,0,0),cam);
  assert.equal(strikes.length,3);
  assert.ok(strikes.every(([distance,pan])=>distance>0 && Math.abs(pan)<=1));
  assert.equal(scene.children.length,2);
  const layer=scene.getObjectByName('Pacific cloud banks');
  assert.ok(layer.geometry.instanceCount>80 && layer.geometry.instanceCount<=248);
  let disposed=0;
  for(const obj of [layer.geometry,layer.material,layer.material.uniforms.densityMap.value])
    obj.addEventListener('dispose',()=>disposed++);
  field.dispose();
  assert.equal(disposed,3);
  assert.equal(scene.children.length,0);
  const fair=new NatureWeather(scene,{hurricane:false,thunder:()=>assert.fail('clear skies')});
  for(let i=0;i<200;i++)fair.update(i/2,cam.position,clear,wind,cam);
  assert.equal(fair.icing,0);
  fair.dispose();
});
